# Documents

**Audience:** members, moderators and owners who write shared notes in a space (session notes, handouts, lesson plans), and anyone who only reads them.

Documents holds written notes for a space. Each space has its own list. Several people can type in a document at once; this is on by default (see "Writing together"). Where an owner has turned that off, one person writes a document at a time with **Edit** and **Done**, and everyone else reads it as it changes. The sections below on **Edit**, **Done** and the edit lock describe that one-at-a-time mode. It works only in a space. This guide was written from the code and the plans, not by using the module; the Documents module's versions 0.1.0 to 0.11.33 are covered.

**Who can:** set on the **Roles** tab under Documents ([Accounts, roles and permissions](userguide-accounts.md)):

- **See the documents** lists and reads them. It starts on for members, moderators and guests.
- **Write and change documents** makes, edits, renames and deletes them. It starts on for members and moderators and off for guests.

An owner always can do both. Tags follow the same rights: reading them needs the first, making one needs the second. Renaming, recolouring and deleting a tag is a separate right ([Spaces](userguide-spaces.md), "Configuration").

## Starter documents

A template can give a new space documents to start from, made once when the space is made: a project brief (Projects), session notes and a handout (Gaming), a learning journal (Education) and a meeting log (Mentoring). They are ordinary documents; edit or delete them like any other. They are never made again, on a change of template or a restore. The default editor (Markdown or Rich text) is each person's own choice; a template does not set it yet.

## The list

Open Documents from the **Layout** menu, under **Show**. The list shows each document's title, a few words of its start, who last changed it and when.

- **View** switches between **List** and **Thumbnails** (a small picture of the page). A Paper document's tile shows a page of its size, with the text up to its first page break. A document that people are editing right now shows their profile pictures, up to three overlapping with a count for the rest, on the corner of its tile or at the left of its row; each picture has a ring in the person's own colour, and their names show on hover. Nothing shows when nobody is editing. "Edited by" still says who saved last. Inside a document, the same people show above the page (in a shared document) or over it (in the reading view, with "Editing now"). When writing together is on, the three dots on a document open its menu. Your choice is kept in your browser.
- **Search documents** in the toolbar narrows the list as you type, to the documents whose title or excerpt contains every word you typed, in any order and any case. It does not match tag names yet ([known-issues](../known-issues.md)).
- **Tags** in the toolbar filters by tag; with several chosen, a document must have all of them.
- **New document** (the **+**) makes one. Titles are up to 120 characters.
- **Open Markdown file** (also in the **+**) makes a new document from a Markdown or text file on your computer (`.md`, `.markdown` or `.txt`, as UTF-8 text). You can also drop one file on the list. The file's name, without its ending, becomes the title. A file that is too big says "That file is too big for a document." and one that is not text says "That does not look like a text file." The file is read in your browser and goes nowhere else. Only people who can write documents are offered it.

## Read a document

Open a document from the list. It shows as a page, in the page colour chosen for it. **Back to all documents** (the arrow at the left of the title bar, before the title) returns to the list.

The title bar shows the open document's title as a dropdown. Its menu lists the space's documents, the most recently changed first, and choosing one opens it. It lists at most 40; past that a grey line says how many more exist, and you find them in the list. People who can write documents also find **New document**, **Rename** and **Delete** there.

- **Save as Markdown file** and **Print** are in the title bar's **...** menu while a document is open, not on the list. **Save as Markdown file** downloads the text as a `.md` file named after the title, with unsaved typing included while you edit. **Print** is the usual Print action: a Paper document prints on its own page size with its margin and page numbers; a Fluid one prints as a plain white page with dark ink and no controls. Neither was tried in a real print dialog or in Safari or Firefox; both were read from the code.
- **Zoom** in the title bar: **Zoom in**, **Zoom out** (the magnifier icons) and the **Zoom** menu with **Fit width** and the levels 50, 75, 100, 125, 150, 200, 300, 400 and 500 percent (100 is the actual size). **Fit width** is the usual. The same icons are in the title bar while you edit. **Fit width** scales the page to the window's width, up to 200 percent. A high zoom is for reading with low vision: in a narrow window the text wraps to the window.
- If someone else is editing, you see **<name> is editing** and the page changes as they save. You do not need to refresh.
- A document can hold headings, bold and italic, lists, checklists, quotes, code, links, tables and formulas. Links use only web addresses, email addresses and links to other objects. In the editor, press a link for **Open link**, **Edit link** and **Remove link** (the menu shows the address as it is written, in its own case, and wraps a long one); Ctrl (Cmd on a Mac) with a click opens it at once. An address you type as plain words (`https://...`, `www.example.org` or `name@site.com`) becomes a link when you press Space or Enter after it. Nothing is loaded from outside the server.
- **Right-click menu.** In the editor, right-click (or press the menu key or Shift+F10 to open it at the cursor) for Cut, Copy, Paste, Select all, Bold, Italic, Link, an **Insert** group (Table, **Picture from your device**, **Add from the Vault**, Page break) and Comment. On a link the menu starts with **Open link** (**Link** below it edits or removes the link); on a page break it starts with **Delete page break**. The reading view, the Markdown box and a locked document keep the browser's own menu.

## Write a document

1. Open the document and choose **Edit**. If someone else is already editing, **Edit** is off and the page says who. Try again when they are done.
2. Type. The formatting bar has **Bold**, **Italic**, **Code**, **Heading**, **Bulleted list**, **Numbered list**, **Checklist**, **Quote**, **Link** and **Insert**. **Insert** (the plus) holds **Table**, **Formula**, **Picture from your device**, **Add from the Vault** and **Page break**. **Link** asks for the address in a small box, and an existing link can be edited or removed.
3. It saves itself about three seconds after you stop typing. Choose **Done** to finish and let the next person edit.

The edit bar has more at its right end: **Editor**, **Layout** and **Page**, described next.

### Markdown or Rich text

**Editor** switches between **Markdown** (the text with its marks, the usual) and **Rich text** (you see headings, bold and lists as you type, with the usual shortcuts such as Ctrl or Cmd with B and I). The text goes from one to the other as Markdown; what is not saved yet stays unsaved. The choice is yours, kept in your browser. A block that Markdown cannot keep exactly is saved as typed, and the editor says so: "This block has formatting Markdown cannot keep exactly; switch to Markdown to check."

**Pasting in Rich text.** Paste from a web page or a word processor keeps the structure: headings, bold, italic, links, lists and tables come across, and the fonts, colours and sizes are dropped, so it takes the document's own look. Pictures are not brought in. If the clipboard holds only plain text, it is read as Markdown: a line starting with `#` becomes a heading, `- ` a list row, and so on. Lines indented by four spaces or a tab become one code block, as in any Markdown. Dropping text onto the editor works the same way; dropped files are ignored. In the Markdown box, pasted formatted content is turned into Markdown the same way.

In **Rich text**, tables are edited in place. Press **Tab** in the last cell to add a row, up to 200 rows; a table has at most 200 rows and 20 columns. While the cursor is in a table, **Insert** shows the **Table** group (rows, columns and alignment) first.

### Paper and Fluid

**Layout** is the document's own, for everyone: **Fluid** (the usual: one page the width of the window) or **Paper** (separate pages of a real size). With **Paper**, the **Page** button's menu has **Page colour...**, a **Page size** (**Letter** or **A4**, with a 1 inch margin) and **Page numbers**. Pages show the same in reading and in the Rich text editor, which adds space where a page ends. **Page break** starts a new page at that line. A page break at the very start of the text makes no blank first page: the text begins on page one. In Rich text, Backspace at the start of the block after a page break, or Delete at the end of the block before it, removes the break.

- The Markdown box is one sheet: it is not split into pages while you type.
- In a window narrower than 60 percent of the page's width, a Paper document is drawn as Fluid until the window is wide again.
- A Paper document of more than 6000 blocks is drawn as one sheet, not paged.
- The page count in the editor and in reading can differ for very large tables: the editor does not split a table between pages.

Good to know:

- **One editor at a time.** Editing holds a lock that your page renews every 10 seconds. If your page goes quiet for about 35 seconds, others can take over.
- **If someone else saved first,** you see "You stopped editing because someone else saved first. Your changes are kept here." and your text stays on the screen so you can copy it. **Close without saving?** asks before it is thrown away. If a save did not go, it says "Not saved. Try Done again."
- **Comment on words.** Select some words in the open document, in the reading view, the rich editor or the Markdown box, choose **Comments** (the speech bubbles in the title bar) and then **Add comment**, or right-click the selected words and choose **Comment** (in the rich editor, and in the reading view; the Markdown box keeps the browser's menu). The words are tinted, and the comment and its replies are in the column beside the document, with **Resolve** and the rest as in every module. Clicking a tinted place opens its thread. The words are found again by their letters and the words around them, so a thread follows its words when other text is added or changed elsewhere, and in any of the three views. In a shared document the place is also kept by its position, so when the same words stand in several places the thread stays on the one you chose, even as others type around it. If the words themselves are changed or deleted, the thread shows under **Detached** with what it was about. A locked document can still be commented on: a comment is not an edit. Comments are not in Print or Save as Markdown. Guests cannot comment.
- **Find in the open document.** The magnifier in the title bar (or **Ctrl F**, **Cmd F** on a Mac) opens the shared find bar under the toolbar; the magnifier stays pressed while the bar is open, and clicking it again closes the bar. Type a phrase: every place it stands is marked, the count reads like "3 of 12", **Next** and **Previous** (or **Enter** and **Shift Enter**) step through them, and **Escape** closes it. It matches the words together, in the order you typed them, in any case. It works in the reading view, the rich editor and the Markdown box. In either editor, **Replace with** and **Replace** or **Replace all** change the words; the reading view, and a locked page, have no Replace. A match stays inside one block, so a phrase does not run across two paragraphs.
- **Margins and the ruler.** A Paper document's page has four margins of its own (top, right, bottom and left, each 0.25 to 3 inches; 1 inch is the usual), saved with the document, so every reader and every printout sees the same page. While you edit a Paper document, a ruler strip runs above the page (left and right margins) and a narrow one beside its first page (top and bottom), both outside the page, as the tools are. They stay one size at any zoom; only their ticks follow the page, thinning out as it gets small. Drag a grip, or select one and press the arrow keys (0.05 inch; **Shift** for 0.25). A drag shows the page as it will be and saves when you let go. The **Page** button's menu has **Margins**: **Normal**, **Narrow**, **Moderate** and **Wide**, and a **Ruler** switch that hides the rulers (this browser's choice). A page always keeps two inches of text. There is no ruler in the reading view, in Fluid, or in a window too narrow for a page.
- **Text size.** While you edit, the **Page** button's menu has **Text size**: **Small**, **Normal** (the usual), **Large**, **Larger** and **Largest**. It is the document's own, for everyone, and headings and code follow it. It does not change the zoom.
- **Font.** The **Page** menu also has **Font**: **Sans** (the usual), **Serif** and **Mono**. It is the document's own, for everyone, and every reader sees it. These are the faces the product already serves; there is no outside font service. One font for the whole document: not per word.
- **Page colour.** **Page colour** (the palette) sets the document's paper for everyone: **Pure White** (the usual), **Creme**, **Light Grey**, **Light Blue**, **Slate**, **Dark Blue** or **Black**. These are fixed colours, the same in light and dark mode.
- **Rename** and **Delete** are in the title-bar dropdown of an open document. Rename asks for the title in a small box.
- A document is at most about 150,000 characters. A paste that would take it over that is not put in, and a note says "That is too big for a document." Paste it in pieces.

## Tags

Choose **Tags** (the tag icon) on an open document to tick the tags it has, or type to find one or to create it with **Create "x"**. A document holds at most 8 tags. A tag name is up to 24 characters, lower case, with letters, digits and dashes. The tags are the space's shared list; the same ones are offered to every module that has tags. Tagging does not need the edit lock. Rename, recolour and delete tags in Configuration ([Spaces](userguide-spaces.md)).

## Trash

**Delete** puts a document in the trash, after asking. Choose **Trash** in the toolbar (with a count) to see them. **Restore** brings one back; **Delete for good** removes it and its text. Anything that has been in the trash for a week is deleted for good the next time an editor opens the list. Only people who can write see the trash.

## If your connection drops

When the connection to the server drops and comes back, Documents reads the list again and catches up on what it missed. Read from code; not tried with a real dropped connection.

## Writing together (on by default)

Since Documents 0.11.33, writing together is on. There is nothing to turn on. An owner can turn it off: choose **Module Configuration** on Documents' card on the **Modules** tab and switch off **Let several people type in a document at once**. An environment that had already saved it as off stays off until an owner switches it on. With it off, the module works one person at a time, as the sections above describe. A document already open keeps the mode it was opened in.

Thomas tried writing together live and it worked. It has not been tried on Safari, an iPad or a phone ([plan-documents-coediting](../plans/plan-documents-coediting.md), [known-issues](../known-issues.md)).

With it on, a document has no **Edit** and no **Done**: it is simply editable by everyone who may write documents, in the rich editor, up to eight people at once.

- **Joining.** The status line says **Joining…** first. After that it shows **Shared** while others are in, and **Saving**, **Saved** or **Not saved yet** while you are alone. **Offline. Your changes are kept here.** shows while the connection is down, and your text stays in the page until it returns.
- **The ninth person** reads along: "Eight people are editing. You can read along." There are no editing controls.
- **Who is here.** When two or more people edit, a row of round pictures shows above the page, each ringed in the person's own colour; the picture of the person who locked the document carries a lock. Click another person's picture to scroll to where they are editing; their cursor flashes once.
- **Other people's cursors.** Each person you are editing with shows as a thin caret in their colour with their name beside it, and the words they have selected are tinted the same colour. A cursor is sent a few times a second while it moves, repeated every few seconds while it stays, and taken away after 20 seconds without news, when the person leaves, or when their page loses focus. **Show cursors** in the **Page** button's menu hides them (this browser's choice; yours still show to others). Not drawn for a person who is only reading along, because a reader has no cursor to send.
- **Saving.** One of the editing pages saves the text a few seconds after the last change, and a page that leaves saves too. If a save does not go, the status line says why ("Could not save.", "Saving is slow right now.", or that the module's storage is full) and your text stays in the page.
- **The Markdown box is off** while others are editing: "Others are editing. The Markdown box is off. Your text is in the document." It comes back when you are alone.
- **Lock.** In the **Page** button's menu, under **Document**, **Lock** stops everyone typing ("Nobody can type until it is unlocked."). The page says "Locked by <name>." with **Unlock**. The person who locked it, an owner and the admin can unlock it; for anyone else **Unlock** is off and says "Only <name> or an owner can unlock." Nobody else can rename or delete a locked document either. The lock is kept by the editing pages, not enforced by the server.
- **Title, page colour and layout** are shared: when one person changes the title or the Page settings, everyone sees it. When a document is deleted, the others are told "This document was deleted." and their text stays on the screen.
- **Two windows of yours.** Open the same document in two tabs or windows and each one is an editor of its own, like two people: they hear each other, a change in one shows in the other, and one of them saves. Your other window's cursor shows with your name and "(other window)". The list still says you are editing while either window has the document open.
- **A window that missed someone's save.** If a window has been alone since it opened (or its connection is not open) and you type in it after someone saved changes it never heard, your changes are joined with theirs by paragraph when it saves. A paragraph you both changed is kept twice, theirs first, so nothing is lost; you can delete the one you do not want. The document opens again from the joined text and says so.
- **A block that cannot be saved** (a rare mix of formatting that a Markdown text cannot hold) is removed, and the page says "A block that could not be saved was removed."
- **A document started again elsewhere** says "This document was updated. Reopening…" and opens again.

## When an agent works on a document

An agent (such as Claude, shown as "Claude (Thomas's agent)") can read documents, make one, rename one, change its page settings and change its words, when its owner has given it the right to change Documents. It works on the stored document and is named as the last editor, like anyone else.

- **Comments:** it can start a comment on words it quotes exactly (they must stand once in the document), when its owner has ticked **Comment** for it. It shows as "Claude (Thomas's agent)"; you can undo it from **What it changed**.
- **Tags:** it can put on and take off tags the space already has (it never makes one), up to 8 on a document, not on a locked one. If it names a tag the space doesn't have, it is refused and told which tags the space has (or that there are none).
- **What it can do:** make a document, rename it, add text at the end or at the end of a section, put a file from the Vault in it, replace words that stand exactly once, replace what is under a heading, and change the layout, page size, page numbers or paper. It can ask to delete a document, which a person must approve.
- **Files from the Vault:** it can put a file that is already in the space's Vault into a document, at the end or at the end of a section it names. A picture shows as a picture (its words are the ones the agent gives, else the file's name) and any other file as a link line with the file's name. The file is not copied: the document points at it in the Vault, as when you drag a file in, and the document then counts among the places the file is used. A document holds at most 20 files from the Vault, and the agent is told "A document can hold 20 files from the Vault." past that. It is refused, with a sentence, for a file that is not in this space's Vault, one it may not see ("That file is not available to you.") and one that has been removed. The agent first adds the file with its own **Add files to the Vault** right ([Agents](userguide-agents.md), "Let it add files"), then asks Documents to place it. The change is in **What it changed** with **Undo**, as the agent's other changes to the words are.
- **Words it replaces must be unambiguous.** If the words stand twice or not at all, it is told how many times and changes nothing; it then says the words just before or after to tell the places apart.
- **A document someone has open gets the change from that page.** The agent's change to the words is handed to the open document and the page that saves it applies it, in a few seconds, as one change; everyone in the document sees it arrive, and what people are typing in other places stays. The agent is told it is waiting, and can read whether it was applied, refused (with the sentence, such as "Those words aren't in the document.") or ran out. If no page answers within 30 seconds the change is not made, and asking again writes it to the stored text if nobody has the document open any more. At most five changes wait on one document. A change to the title or the page settings is made at once. A document that is locked says "That document is locked."
- **The 150,000-character limit holds** for what an agent writes, as it does for you.

### Pictures

**Insert**, then **Picture from your device**, chooses a picture file (JPEG, PNG, WebP or GIF; a GIF becomes its first frame) and puts it at the caret. You can also paste a picture or drop one on the page. For one picture a small box asks for its words, which screen readers say and which show if the picture cannot load; leave it empty if you like, and it shows as "Picture". Several pictures added together go in as one change, so one **Undo** takes them all out.

- **Size and place.** In the rich editor, pick a picture and drag the round handle on its lower right corner to make it narrower or wider (down to 5 percent of the line, up to the whole line). Press a picture for a menu: **Left**, **Centre** or **Right** put it on a line of its own, **In the line of words** puts it back among the words, **Full width** and **Original size** set the width. In the Markdown box these are the picture's title, `![words](upload:... "45% right")`.
- **From the Vault.** **Insert**, then **Add from the Vault**, opens the file picker; tick one or more files and press **Pick**. Or drag a file from a row in the Vault onto the text, and it goes in where you let go. A picture (a file the Vault knows as a picture) goes in as a picture; any other file goes in as a link line that shows the file's name and opens the file (in the reading view press it; in the editor use Ctrl or Cmd with a click, or **Enter** on the picked line). Nothing is copied: the document points at the Vault file, so it shows only to people who may see that file, the Vault shows the document under **Where it is used**, and a file that is renamed shows its new name. A file that is removed reads "File removed" in the line, one whose bytes are gone "File missing", and one you may not see "Not available to you". Take the picture or the line out of the text and the link goes. A document holds up to 20 files from the Vault, pictures and link lines together; what would go over is left out, and a note says so. Size, place and caption work as for any picture.
- The picture is sent first; it goes into the text only once it is kept, so a refused picture leaves the document as it was and says why.
- A picture is as wide as its text at most. On a Paper page it is scaled to fit one page and is never cut across two.
- In the Markdown box a picture is one line, `![words](upload:...)`. Leave the line as it is; the address is the picture's place in Documents.
- **Save as Markdown file** on a document with pictures downloads a zip: the Markdown file and a `pictures` folder it points at (`![words](pictures/1.jpg)`), so another Markdown tool shows the pictures. A document with no pictures downloads as a plain `.md`. A picture that could not be fetched keeps its words with an empty address, and you are told how many. A picture from the Vault is saved into the zip as a PNG drawn from what you see (a very large one as a JPEG), not as the Vault's own file.
- A picture's file stays in the space when you take the picture out of the document, so **Undo** and the trash keep working. Each space keeps up to 500 pictures of up to 10 MB.
- **Caption.** Press a picture in the rich editor and choose **Add a caption** (then **Change the caption** or **Remove the caption**). The words show under the picture, centred, in the reading view, the editor and print. A picture with a caption stands on a line of its own. In the Markdown box it is written inside the picture's quotes after a colon, `![words](upload:... "45% right: Words under it")`; a caption cannot hold a double quote, a backslash or a bar. **Save as Markdown file** writes it as an italic line under the picture.
- **Remove unused pictures** (the list's menu, for anyone who can write) counts the pictures that are in no document, the trash included, and were added over a week ago. It says how much space they use and asks before it removes them for good. You remove the ones you added; an owner removes any.
- In a window with no way to load files from Documents (a module run in a sandboxed frame) the picture's words show instead.

## What it does not do yet

Links to other documents are planned.
