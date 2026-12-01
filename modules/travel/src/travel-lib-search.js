  // Search (issue #1329): which objects a typed query finds, for the toolbar's search box. The matching itself is the SDK's
  // (host.util.text: every word typed, any case); this file only says where to look. The page defines `searchText` ahead of this
  // code, as Research does, and a page that has none (the dashboard widget) never searches.
  const tvSearch = typeof searchText !== 'undefined' ? searchText : null;

  // What an object is searched by: what its card shows. `nameOf(key)` is the name of an owner.
  function searchFields(item, nameOf) {
    if (!item || typeof item !== 'object') return [];
    const owners = Array.isArray(item.owners) ? item.owners.map((k) => (typeof nameOf === 'function' ? nameOf(k) : '')) : [];
    return [item.title, item.place, item.address, item.notes, item.confirm, item.from, item.to, item.operator, item.number, ...owners];
  }
  // Whether `query` finds `item`; no words in the query finds everything.
  const searchHit = (query, item, nameOf) => (tvSearch ? tvSearch.matchAll(query, searchFields(item, nameOf)) : true);
  // Whether there is anything typed to look for.
  const searchOn = (query) => Boolean(tvSearch && tvSearch.words(query).length);
  // What a decision (a poll or a task from another module) is searched by.
  const decisionFields = (c) => (c && typeof c === 'object' ? [c.title, c.subtitle, c.kindName, c.module && c.module.name] : []);
  const decisionHit = (query, c) => (tvSearch ? tvSearch.matchAll(query, decisionFields(c)) : true);
