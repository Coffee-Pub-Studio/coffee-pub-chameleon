// What a full list gives up, so that no one's records push out another's: the oldest one of whoever has the most.
'use strict';

// `list` without that one, as { list, oldest }, or null when nothing in it may go. `ownerOf(record)` says whose a record is
// (each record has its time in `at`), `may(record)` which ones may go.
function dropFromMost(list, ownerOf, may = () => true) {
  const held = new Map();
  for (const r of list) if (may(r)) { if (!held.has(ownerOf(r))) held.set(ownerOf(r), []); held.get(ownerOf(r)).push(r); }
  const most = [...held.values()].sort((a, b) => b.length - a.length)[0];
  if (!most) return null;
  const oldest = most.reduce((a, b) => (b.at < a.at ? b : a));
  return { list: list.filter((r) => r !== oldest), oldest };
}

module.exports = { dropFromMost };
