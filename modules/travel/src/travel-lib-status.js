  // An object's status (issue #12): the words and the icon each one shows, on a card's chip, in the "..." menu, in the editor and
  // in the toolbar's filter. Never colour alone: the chip always has its icon and its word. `tone` is the SDK chip's own tone
  // (theme tokens only). The values kept on an object are STATUSES (travel-lib.js); none is the default.
  const STATUS_INFO = {
    action: { label: 'Action required', icon: 'circle-exclamation', tone: 'warn' },
    tentative: { label: 'Tentative', icon: 'hourglass-half', tone: 'neutral' },
    locked: { label: 'Locked in', icon: 'lock', tone: 'ok' },
  };
  // Whether an object can have a status: what a person plans, not a marker on the plan.
  const canHaveStatus = (item) => Boolean(item) && typeof item === 'object' && item.kind !== 'block' && item.kind !== 'lane';
  // The status filter: '' is every object; 'none' the objects that can have one and have none; else that status.
  function statusHit(filter, item) {
    if (!filter) return true;
    if (!canHaveStatus(item)) return false;
    if (filter === 'none') return !item.status;
    return item.status === filter;
  }
  // How many objects have each status, and how many could have one and have none: { action, tentative, locked, none }.
  function statusCounts(items) {
    const out = { action: 0, tentative: 0, locked: 0, none: 0 };
    for (const i of items || []) {
      if (!canHaveStatus(i)) continue;
      if (STATUS_INFO[i.status]) out[i.status] += 1;
      else out.none += 1;
    }
    return out;
  }
  // The objects marked Action required, for the Decisions view's group of that name (Thomas, 2026-12-01): they count as open there.
  // By day, then time, no day last.
  function actionRequired(items) {
    return (Array.isArray(items) ? items : []).filter((i) => canHaveStatus(i) && i.status === 'action')
      .sort((a, b) => String(a.date || '9999').localeCompare(String(b.date || '9999')) || String(a.time || '99').localeCompare(String(b.time || '99')) || String(a.id).localeCompare(String(b.id)));
  }
