// Opens a board from the list the Whiteboard opens on (the page's `#boards` list, drawn by host.ui.objectList), for the live
// checks that need the board itself: it waits for the first board's row (or the one given by id) and presses it, then waits for the
// board to be the view. Not a check: it is in a folder of its own so `npm run check` does not run it.
export async function openBoard(tab, id = '') {
  const row = `#module-frame >>> #boards .sdk-object${id ? `[data-id="${id}"]` : ''} .sdk-open`;
  await tab.waitFor(row);
  await tab.click(row);
  await tab.waitFor('#module-frame >>> #app[data-view="board"]');
}
