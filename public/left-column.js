// The one left column's data (documentation/plans/plan-top-level-models.md, Model 6; Thomas, 2026-12-20). public/space-nav.js
// draws the column; this fills its two parts on every page that has it (the space page, Home included, and the Calendar,
// To-do and Map pages), from reads the person already has, so it needs no new sight:
//   - your places: Today, then the destinations GET /api/destinations lists for this person (brand.js's destinationsNow and
//     app:destinations) that they keep on (PLACES_KEY, set on their profile), Today's count the person's Today read's needs;
//   - the project's heading, the space word with the mark "N other need you" from the same read's `spaces` rows;
//   - with no space open, the column's own switcher, "Choose a <space>", whose menu is the shared switcher's (brand.js,
//     openSwitcher). A page that holds a space (space.js, in a space) shows its own switcher and workspaces instead.
// The Today read is GET /api/today, the one Home draws; it is read once as the column starts and again when asked (refresh).
import { api, destinationsNow, openSwitcher, word } from '/brand.js';
import { columnPlaces, otherNeedWords, readPlaceChoice, PLACES_KEY } from '/space-nav.js';

export function placeChoiceNow(doc = document) {
  try { return readPlaceChoice(doc.defaultView?.localStorage?.getItem(PLACES_KEY) ?? null); } catch { return {}; }
}

// `current()`: the place whose page shows ('today', a destination's id, or ''); `open()`: the id of the space open on this
// page, or ''; `holds()`: whether the page shows that space's own switcher and workspaces in the column.
export function wireLeftColumn(spaceNav, { current = () => '', open = () => '', holds = () => false } = {}) {
  let today = null; // { needs, spaces } from GET /api/today, or null until read (or when refused)
  function paint() {
    const doc = spaceNav.el.ownerDocument;
    spaceNav.showPlaces(columnPlaces({ destinations: destinationsNow(), needs: today ? today.needs.length : null, current: current(), choice: placeChoiceNow(doc) }));
    spaceNav.showProject({ shown: true, word: word('space', { cap: true }), mark: otherNeedWords(today ? today.spaces : [], open()) });
    const held = holds();
    spaceNav.showChooser({ on: !held, label: `Choose ${word('space', { a: true })}` });
    if (!held) spaceNav.el.setAttribute('aria-label', `Your places and ${word('space', { many: true })}`); // a held space names it
  }
  let asking = 0;
  async function refresh() {
    const n = ++asking;
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      const got = await api('GET', `/api/today${tz ? `?tz=${encodeURIComponent(tz)}` : ''}`);
      if (n !== asking) return;
      today = { needs: Array.isArray(got?.needs) ? got.needs : [], spaces: Array.isArray(got?.spaces) ? got.spaces : [] };
    } catch {
      if (n !== asking) return;
      today = null; // no counts and no mark: the column still leads everywhere
    }
    paint();
  }
  document.addEventListener('app:destinations', paint);
  // The person's choice on their profile, from another tab of this browser.
  window.addEventListener('storage', (event) => { if (event.key === PLACES_KEY) paint(); });
  paint();
  refresh();
  return { paint, refresh, pick: (from) => openSwitcher(from) };
}
