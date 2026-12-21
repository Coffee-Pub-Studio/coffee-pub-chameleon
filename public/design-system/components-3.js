/* The Design System page's catalog, part 3: feedback (toasts and banners, tooltips, empty and loading states, progress) and
   content (chips, avatars, chat messages, the journey, the calendar, markers, day cards), then the live SDK pieces (window.DS_LIVE:
   the real public/sdk/host.js mounts them; ds.js draws them) and what this page cannot mount. How a family is written: components.js. */
window.DS_FAMILIES = window.DS_FAMILIES || [];
window.DS_NOT_MOUNTED = window.DS_NOT_MOUNTED || [];
(() => {
  const { fa } = window.DSH;
  const F = window.DS_FAMILIES;
  const row = (inner, gap = 8) => `<div style="display:flex;flex-wrap:wrap;align-items:center;gap:${gap}px">${inner}</div>`;

  // ---- Toasts and banners ----
  const toast = (kind, icon, title, text, extra = '') => `<div class="sdk-toast" data-kind="${kind}" role="status"><span class="sdk-toast-icon" aria-hidden="true">${fa(icon)}</span><div class="sdk-toast-body"><span class="sdk-toast-title">${title}</span>${text ? `<span class="sdk-toast-text">${text}</span>` : ''}</div><div class="sdk-toast-end"><button type="button" class="sdk-icon-btn btn-quiet btn-small" aria-label="Close">${fa('xmark')}</button></div>${extra}</div>`;
  const banner = (kind, icon, text, action) => `<div class="sdk-banner" data-kind="${kind}" role="status"><span class="sdk-banner-icon" aria-hidden="true">${fa(icon)}</span><span class="sdk-banner-text">${text}</span>${action ? `<button type="button" class="btn btn-small sdk-banner-action">${action}</button>` : ''}<button type="button" class="sdk-icon-btn btn-quiet btn-small sdk-banner-close" aria-label="Close">${fa('xmark')}</button></div>`;
  F.push({
    id: 'toasts', group: 'Feedback', name: 'Toasts and banners',
    desc: 'A toast is <code>.sdk-toast</code> in the one stack <code>.sdk-toasts</code> (public/brand.js; a module asks with <code>host.ui.toast</code>): <code>.sdk-toast-icon</code>, <code>.sdk-toast-body</code> (<code>.sdk-toast-title</code>, <code>.sdk-toast-text</code>), <code>.sdk-toast-end</code>, <code>.sdk-toast-actions</code>. A banner is <code>.sdk-banner</code> across the top of a page or module (<code>.sdk-banner-wide</code> the full width; <code>.sdk-banner-lead</code> one step larger, for the one thing to do first). The kind is <code>data-kind</code>: info (the default), ok, warn, danger.',
    variants: [
      { wide: true, n: 'Toasts, each kind', ctx: 'app', sel: '.sdk-toast', html: '<div class="sdk-toasts" style="position:static;pointer-events:auto">' + toast('info', 'circle-info', 'Saved in Places.') + toast('ok', 'circle-check', 'Ben joined the call') + toast('warn', 'triangle-exclamation', 'The map is still loading', 'It may take a minute.') + toast('danger', 'circle-xmark', 'Could not save', 'Check the connection and try again.') + '</div>' },
      { wide: true, n: 'With actions', ctx: 'app', sel: '.sdk-toast-actions', html: '<div class="sdk-toasts" style="position:static;pointer-events:auto">' + toast('info', 'comments', 'Ana', 'Shall we book the train?', '<div class="sdk-toast-actions"><button type="button" class="btn btn-small">Open the chat</button></div>') + '</div>' },
      { n: 'Banners .sdk-banner', ctx: 'app', sel: '.sdk-banner', wide: true, html: '<div style="display:grid;gap:8px">' + banner('info', 'circle-info', 'This space is shared with <b>4 people</b>.') + banner('warn', 'triangle-exclamation', 'You are offline. Changes are saved when you are back.', 'Try again') + banner('danger', 'circle-xmark', 'The module could not start.', 'Reload') + banner('ok', 'circle-check', 'Everything is up to date.') + '</div>' },
      { n: 'In a module', ctx: 'host', sel: '.sdk-banner', wide: true, html: banner('warn', 'triangle-exclamation', 'The flight lookup is not set up.', 'Set it up') },
      { n: 'Edge to edge .sdk-banner-full', ctx: 'app', sel: '.sdk-banner-full', wide: true, note: 'The banner about the whole screen: the full width under the top bar, square, the safe areas at its sides. The offline banner is this, drawn by <code>window.hostOffline.mount(topBar)</code> (public/sdk/host.js): the plan\'s sentence and how old the page is while offline, then "Back online." for three seconds. A sheet\'s "Not saved." with Try again is this under the sheet\'s bar.', html: '<div style="display:grid;gap:8px;max-width:390px"><div class="sdk-banner sdk-banner-full" data-kind="warn"><span class="sdk-banner-icon" aria-hidden="true">' + fa('wifi', 'fa-fw') + '</span><span class="sdk-banner-text"><b>You\'re offline.</b> Changes will not be saved until you\'re back. This is what you saw 5 minutes ago.</span></div><div class="sdk-banner sdk-banner-full" data-kind="ok" role="status"><span class="sdk-banner-icon" aria-hidden="true">' + fa('check', 'fa-fw') + '</span><span class="sdk-banner-text"><b>Back online.</b></span></div><div class="sdk-banner sdk-banner-full" data-kind="danger" role="alert"><span class="sdk-banner-icon" aria-hidden="true">' + fa('circle-exclamation', 'fa-fw') + '</span><span class="sdk-banner-text"><b>Not saved.</b> You\'re offline. Your changes are kept here.</span><button type="button" class="btn btn-small sdk-banner-action">Try again</button></div></div>' },
      { n: 'Lead .sdk-banner-lead', ctx: 'app', sel: '.sdk-banner-lead', wide: true, note: 'The one thing to do first on a page (Home\'s next step): 16px words, a 32px icon, a hairline in the kind\'s colour and a Primary action. One on a page at most; on a phone the action takes its own line.', html: '<div style="display:grid;gap:8px;max-width:560px"><div class="sdk-banner sdk-banner-lead" data-kind="ok"><span class="sdk-banner-icon" aria-hidden="true">' + fa('video') + '</span><span class="sdk-banner-text">3 people are in a call in The Salt Crown now.</span><button type="button" class="btn btn-primary sdk-banner-action">Enter</button></div><div class="sdk-banner sdk-banner-lead" data-kind="warn"><span class="sdk-banner-icon" aria-hidden="true">' + fa('triangle-exclamation') + '</span><span class="sdk-banner-text">Proofread the menu page is overdue by 2 days in Linden Bakery.</span><button type="button" class="btn btn-primary sdk-banner-action">Open</button></div></div>' },
    ],
  });

  // ---- Tooltips ----
  F.push({
    id: 'tooltips', group: 'Feedback', name: 'Tooltips',
    desc: 'One tooltip, drawn by public/tooltip.js for any control with <code>data-tip</code> (and <code>data-tip-keys</code> for a shortcut, shown as <code>kbd</code>): <code>.sdk-tooltip</code>, placed above, below or beside, with its arrow. <code>.sdk-truncate</code> cuts a line with an ellipsis; with <code>data-tip-if-truncated</code> the whole shows as a tooltip. Here they are drawn in place and shown.',
    variants: [
      { n: 'Above and below', ctx: 'app', sel: '.sdk-tooltip', html: row('<div class="sdk-tooltip" data-show data-arrow data-placement="top" style="position:relative;margin-top:8px">Microphone <kbd>M</kbd></div><div class="sdk-tooltip" data-show data-arrow data-placement="bottom" style="position:relative">Open as a window</div><div class="sdk-tooltip" data-show style="position:relative;max-width:200px">A longer tooltip wraps at its width and stays short.</div>', 24) },
      { n: 'A cut line .sdk-truncate', ctx: 'app', sel: '.sdk-truncate', html: '<p class="sdk-truncate" style="max-width:220px" data-tip-if-truncated>Packing list for the long weekend in the mountains</p>' },
    ],
  });

  // ---- States ----
  F.push({
    id: 'states', group: 'Feedback', name: 'Empty, loading and error states',
    desc: 'Nothing yet is <code>.sdk-empty</code> (an icon, <code>.sdk-empty-title</code>, <code>.sdk-empty-text</code>, <code>.sdk-empty-actions</code>; <code>data-kind="error"</code> when it failed; <code>.sdk-bigger</code> is the phone\'s card for a module made for a bigger screen, drawn only by <code>hostPhone.draw</code>, its actions stacked); in a small place, one line: <code>.sdk-empty-line</code>. Loading is the one skeleton, <code>.sdk-skel</code> (<code>-line</code>, <code>-title</code>, <code>-dot</code>, <code>-block</code>, laid out with <code>-row</code>, <code>-stack</code>, <code>-card</code>, <code>-list</code>, <code>-grid</code>), or the spinner <code>.sdk-spinner</code> (<code>-sm</code>, <code>-lg</code>).',
    variants: [
      { wide: true, n: 'Empty .sdk-empty', ctx: 'app', sel: '.sdk-empty', html: '<div class="sdk-empty">' + fa('inbox') + '<p class="sdk-empty-title">Nothing here yet</p><p class="sdk-empty-text">Add the first place with New.</p><div class="sdk-empty-actions"><button type="button" class="btn btn-primary">' + fa('plus') + ' New</button></div></div>' },
      { wide: true, n: 'Failed', ctx: 'app', sel: '.sdk-empty[data-kind="error"]', html: '<div class="sdk-empty" data-kind="error">' + fa('triangle-exclamation') + '<p class="sdk-empty-title">Could not load the calendar</p><p class="sdk-empty-text">Check the connection.</p><div class="sdk-empty-actions"><button type="button" class="btn">Try again</button></div></div>' },
      { wide: true, n: 'Made for a bigger screen .sdk-bigger', ctx: 'app', sel: '.sdk-bigger', html: '<section class="sdk-empty sdk-bigger" style="max-width:390px">' + fa('chalkboard') + '<h2 class="sdk-empty-title">Whiteboard</h2><p class="sdk-empty-text">This opens best on a bigger screen. Open it on your computer.</p><div class="sdk-empty-actions"><button type="button" class="btn btn-primary">' + fa('link') + ' Copy link</button><button type="button" class="btn">' + fa('share-from-square') + ' Share</button></div><p class="sdk-empty-text sdk-bigger-status" role="status"></p></section>' },
      { wide: true, n: 'One line .sdk-empty-line', ctx: 'app', sel: '.sdk-empty-line', html: '<div style="display:grid;gap:8px;max-width:420px"><div class="sdk-empty-line">' + fa('magnifying-glass') + ' Nothing matches "museum".</div><div class="sdk-empty-line" data-kind="error">' + fa('triangle-exclamation') + ' Could not load. <button type="button" class="btn btn-small">Try again</button></div></div>' },
      { wide: true, n: 'Skeleton .sdk-skel', ctx: 'app', sel: '.sdk-skel', note: 'Under reduced motion it holds still.', html: '<div class="sdk-skel-list" style="max-width:420px" aria-busy="true" aria-label="Loading"><div class="sdk-skel-row"><span class="sdk-skel sdk-skel-dot"></span><span class="sdk-skel-stack"><span class="sdk-skel sdk-skel-title"></span><span class="sdk-skel sdk-skel-line"></span></span></div><div class="sdk-skel-row"><span class="sdk-skel sdk-skel-dot"></span><span class="sdk-skel-stack"><span class="sdk-skel sdk-skel-title"></span><span class="sdk-skel sdk-skel-line"></span></span></div></div>' },
      { wide: true, n: 'Skeleton cards', ctx: 'app', sel: '.sdk-skel-card', html: '<div class="sdk-skel-grid" aria-busy="true" aria-label="Loading"><div class="sdk-skel-card"><span class="sdk-skel sdk-skel-block"></span><span class="sdk-skel sdk-skel-title"></span><span class="sdk-skel sdk-skel-line"></span></div><div class="sdk-skel-card"><span class="sdk-skel sdk-skel-block"></span><span class="sdk-skel sdk-skel-title"></span><span class="sdk-skel sdk-skel-line"></span></div></div>' },
      { n: 'Spinner .sdk-spinner', ctx: 'app', sel: '.sdk-spinner', html: row('<span class="sdk-spinner sdk-spinner-sm" role="status" aria-label="Loading"></span><span class="sdk-spinner" role="status" aria-label="Loading"></span><span class="sdk-spinner sdk-spinner-lg" role="status" aria-label="Loading"></span><button type="button" class="btn btn-primary" aria-busy="true"><span class="sdk-spinner sdk-spinner-sm" aria-hidden="true"></span> Saving</button>', 16) },
      { wide: true, n: 'In a module', ctx: 'host', sel: '.sdk-empty', html: '<div class="sdk-empty">' + fa('list-check') + '<p class="sdk-empty-title">Nothing to do</p><p class="sdk-empty-text">Everything is done.</p></div>' },
    ],
  });

  // ---- Progress ----
  const bar = (pct, cls = '', planned) => `<div class="sdk-progress${cls}" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Spent">${planned ? `<span class="sdk-progress-planned" style="--pct:${planned}%"></span>` : ''}<span class="sdk-progress-fill" style="--pct:${pct}%"></span></div>`;
  F.push({
    id: 'progress', group: 'Feedback', name: 'Progress and meters',
    desc: 'A bar is <code>.sdk-progress</code> with <code>.sdk-progress-fill</code> (its share in <code>--pct</code>) and, for a budget, <code>.sdk-progress-planned</code>. <code>.warn</code> is almost full, <code>.over</code> over, <code>.indeterminate</code> unknown; <code>.sdk-progress-sm</code> thin, <code>.sdk-progress-short</code> beside text. A native <code>progress.sdk-progress</code> looks the same. With its words it is <code>.sdk-meter</code>. Parts of a whole by count are <code>.sdk-tally</code> (a split bar and its key in words); a day\'s timed things on its hours are <code>.sdk-dayline</code>; how late something is, a mark a day, is <code>.sdk-lateline</code>. The marks, one shape for each kind of thing, are <code>.sdk-mark</code> (<code>data-kind</code> event, due, late, decision, safe, look); the pace, an arrow and its words, is <code>.sdk-pace</code>; the part of a bar past its target is <code>.sdk-progress-over</code>. A poll option\'s share sits behind its row: <code>.sdk-progress-behind</code>. The call\'s microphone level is <code>.sdk-mic</code>.',
    variants: [
      { wide: true, n: 'Bars', ctx: 'app', sel: '.sdk-progress', html: '<div style="display:grid;gap:12px;max-width:360px">' + bar(40) + bar(55, '', 75) + bar(92, ' warn') + bar(100, ' over') + '<div class="sdk-progress indeterminate" role="progressbar" aria-label="Loading"><span class="sdk-progress-fill"></span></div><progress class="sdk-progress" value="30" max="100" aria-label="Upload"></progress>' + bar(60, ' sdk-progress-sm') + '</div>' },
      { wide: true, n: 'Meter .sdk-meter', ctx: 'app', sel: '.sdk-meter', html: '<div class="sdk-meter" style="max-width:360px"><div class="sdk-meter-head"><span class="sdk-meter-label">Food</span><span class="sdk-meter-value"><b>€320</b> of €500</span></div>' + bar(64, '', 80) + '<span class="sdk-meter-sub">€180 left</span></div>' },
      { wide: true, n: 'Behind a row .sdk-progress-behind', ctx: 'app', sel: '.sdk-progress-behind', html: '<div class="sdk-list" style="max-width:360px"><div class="sdk-row" style="position:relative;overflow:hidden"><span class="sdk-progress-behind" style="--pct:62%"></span><span class="sdk-row-main"><span class="sdk-row-title">Fish place by the river</span></span><span class="sdk-row-meta">62%</span></div><div class="sdk-row" style="position:relative;overflow:hidden"><span class="sdk-progress-behind" style="--pct:38%"></span><span class="sdk-row-main"><span class="sdk-row-title">Tapas bar</span></span><span class="sdk-row-meta">38%</span></div></div>' },
      { wide: true, n: 'Marks .sdk-mark', ctx: 'app', sel: '.sdk-mark', note: 'One small shape for each kind of thing, the same on every page: a circle for an event, a square for due, a triangle in the danger colour for late, a diamond for a decision, a hollow ring in the OK colour for safe to leave, a ring with a dot in the warn colour for needs a look. The shape says the kind, so the colour is never the only cue. Never alone: words beside it (then it is <code>aria-hidden</code>), its own <code>role="img"</code> and <code>aria-label</code>, or a <code>.visually-hidden</code> word after it. <code>--mk</code> sizes it. Home\'s week and its status labels.', html: '<div style="display:flex;flex-wrap:wrap;gap:16px;align-items:center"><span style="display:inline-flex;align-items:center;gap:6px"><span class="sdk-mark" data-kind="event" aria-hidden="true"></span>Event</span><span style="display:inline-flex;align-items:center;gap:6px"><span class="sdk-mark" data-kind="due" aria-hidden="true"></span>Due</span><span style="display:inline-flex;align-items:center;gap:6px"><span class="sdk-mark" data-kind="late" aria-hidden="true"></span>Late</span><span style="display:inline-flex;align-items:center;gap:6px"><span class="sdk-mark" data-kind="decision" aria-hidden="true"></span>Decision</span><span style="display:inline-flex;align-items:center;gap:6px"><span class="sdk-mark" data-kind="safe" aria-hidden="true"></span>Safe to leave</span><span style="display:inline-flex;align-items:center;gap:6px"><span class="sdk-mark" data-kind="look" aria-hidden="true"></span>Needs a look</span><span class="sdk-mark" data-kind="due" role="img" aria-label="Due" style="--mk:12px"></span></div>' },
      { n: 'Pace .sdk-pace', ctx: 'app', sel: '.sdk-pace', note: 'An arrow and its words: <code>data-dir="down"</code> behind (the warn colour), <code>"up"</code> ahead (the OK colour), none on pace; <code>data-tone</code> sets the colour when the status says otherwise (late is danger). The arrow is <code>aria-hidden</code>; the words say it. Home\'s cards and Why now.', html: '<div style="display:grid;gap:8px"><span class="sdk-pace" data-dir="down" data-tone="warn"><i class="fa-solid fa-arrow-down fa-fw sdk-pace-arrow" aria-hidden="true"></i><span class="sdk-pace-words">Behind by 5 days</span></span><span class="sdk-pace" data-dir="down" data-tone="danger"><i class="fa-solid fa-arrow-down fa-fw sdk-pace-arrow" aria-hidden="true"></i><span class="sdk-pace-words">Late: 3 left</span></span><span class="sdk-pace" data-dir="up" data-tone="ok"><i class="fa-solid fa-arrow-up fa-fw sdk-pace-arrow" aria-hidden="true"></i><span class="sdk-pace-words">Ahead by 2 days</span></span><span class="sdk-pace" data-tone="ok"><span class="sdk-pace-words">On pace</span></span></div>' },
      { wide: true, n: 'Over the target .sdk-progress-over', ctx: 'app', sel: '.sdk-progress-over', note: 'A bar spent past its target: the fill stops at the target (<code>--pct</code>) and the part past it (from <code>--at</code>, the same share) is striped in the danger colour. Its words say how much. <code>.sdk-progress.over</code> stays for a bar that does not know where its target sits.', html: '<div style="display:grid;gap:6px;max-width:360px"><div class="sdk-progress" role="progressbar" aria-valuenow="109" aria-valuemin="0" aria-valuemax="100" aria-label="Spent"><span class="sdk-progress-fill" style="--pct:92%"></span><span class="sdk-progress-over" style="--at:92%"></span></div><span>$17,400 spent · $1,400 over the $16,000 target</span></div>' },
      { n: 'Microphone level .sdk-mic', ctx: 'app', sel: '.sdk-mic', html: row('<span class="sdk-mic" style="--pct:20%" aria-hidden="true">' + fa('microphone') + '</span><span class="sdk-mic" style="--pct:70%" aria-hidden="true">' + fa('microphone') + '</span>', 12) },
      { wide: true, n: 'In a module', ctx: 'host', sel: '.sdk-progress', html: '<div style="max-width:360px">' + bar(48, '', 70) + '</div>' },
      { wide: true, n: 'Tally .sdk-tally', ctx: 'app', sel: '.sdk-tally', note: 'One bar split into parts by count (each part\'s share as <code>--w</code>), each in its tone (<code>data-tone</code>: danger, warn, ok, info, neutral), with its key in words under it in the same order; the bar is hidden from a screen reader and the key is read. Home\'s Needs you.', html: '<div class="sdk-tally" style="max-width:420px"><span class="sdk-tally-bar" aria-hidden="true"><span class="sdk-tally-part" data-tone="danger" style="--w:37.5%"></span><span class="sdk-tally-part" data-tone="warn" style="--w:25%"></span><span class="sdk-tally-part" data-tone="info" style="--w:25%"></span><span class="sdk-tally-part" data-tone="neutral" style="--w:12.5%"></span></span><ul class="sdk-tally-keys"><li class="sdk-tally-key" data-tone="danger"><span class="sdk-tally-swatch" aria-hidden="true"></span>3 overdue</li><li class="sdk-tally-key" data-tone="warn"><span class="sdk-tally-swatch" aria-hidden="true"></span>2 due today</li><li class="sdk-tally-key" data-tone="info"><span class="sdk-tally-swatch" aria-hidden="true"></span>2 to answer</li><li class="sdk-tally-key" data-tone="neutral"><span class="sdk-tally-swatch" aria-hidden="true"></span>1 ask</li></ul></div>' },
      { wide: true, n: 'Day line .sdk-dayline', ctx: 'app', sel: '.sdk-dayline', note: 'A day\'s hours as a track: each timed thing a span (<code>--at</code>, <code>--w</code> in % of the hours shown; <code>data-state</code> past or now), the line at now, and the hours under it. A picture (<code>role="img"</code>) with its words as its name; the list beside it says each thing. Home\'s Today.', html: '<div class="sdk-dayline" role="img" aria-label="3 things with a time today, from 9:30 AM. It is 4:00 PM now." style="max-width:420px"><span class="sdk-dayline-track"><span class="sdk-dayline-span" data-state="past" style="--at:10.71%;--w:3.57%"></span><span class="sdk-dayline-span" data-state="now" style="--at:50%;--w:7.14%"></span><span class="sdk-dayline-span" style="--at:82.14%;--w:14.29%"></span><span class="sdk-dayline-now" style="--at:57.14%"></span></span><span class="sdk-dayline-hours" aria-hidden="true"><span class="sdk-dayline-hour" data-edge="start" style="--at:0%">8 AM</span><span class="sdk-dayline-hour" style="--at:25%">11 AM</span><span class="sdk-dayline-hour" style="--at:50%">3 PM</span><span class="sdk-dayline-hour" style="--at:75%">6 PM</span><span class="sdk-dayline-hour" data-edge="end" style="--at:100%">10 PM</span></span></div>' },
      { n: 'Lateness line .sdk-lateline', ctx: 'app', sel: '.sdk-lateline', note: 'How late, as marks (design 5b): the shared late mark (<code>.sdk-mark</code> with <code>data-kind="late"</code>, a red triangle) once for each day late up to a week; past a week one mark only, and its words say the number ("84 days late"), so a long lateness is never a long row. A picture, hidden from a screen reader: its words always sit beside it. Home\'s Why now, its late rows, the week\'s Late column and the space cards.', html: '<div style="display:grid;gap:12px"><span style="display:flex;align-items:center;gap:8px"><span class="sdk-lateline" aria-hidden="true"><span class="sdk-mark" data-kind="late"></span></span><span>1 day late</span></span><span style="display:flex;align-items:center;gap:8px"><span class="sdk-lateline" aria-hidden="true"><span class="sdk-mark" data-kind="late"></span><span class="sdk-mark" data-kind="late"></span><span class="sdk-mark" data-kind="late"></span><span class="sdk-mark" data-kind="late"></span><span class="sdk-mark" data-kind="late"></span></span><span>Due Sun, Dec 13 · 5 days late</span></span><span style="display:flex;align-items:center;gap:8px"><span class="sdk-lateline" aria-hidden="true"><span class="sdk-mark" data-kind="late"></span><span class="sdk-mark" data-kind="late"></span><span class="sdk-mark" data-kind="late"></span><span class="sdk-mark" data-kind="late"></span><span class="sdk-mark" data-kind="late"></span><span class="sdk-mark" data-kind="late"></span><span class="sdk-mark" data-kind="late"></span></span><span>7 days late</span></span><span style="display:flex;align-items:center;gap:8px"><span class="sdk-lateline" aria-hidden="true"><span class="sdk-mark" data-kind="late"></span></span><span>84 days late</span></span></div>' },
    ],
  });

  // ---- Board (host.ui.board) ----
  const bdCard = (title, o = {}) => '<li class="sdk-board-item' + (o.cls || '') + '"><div class="sdk-board-card" role="group" tabindex="-1"><div class="sdk-board-content">' + title + '</div><button type="button" class="sdk-icon-btn btn-quiet btn-small sdk-board-more" tabindex="-1" aria-haspopup="menu" aria-label="More: ' + title + '"><span class="ic" aria-hidden="true">' + fa('ellipsis-vertical') + '</span></button></div></li>';
  const bdCol = (label, count, cards, o = {}) => '<section class="sdk-board-col' + (o.folded ? ' is-folded' : '') + (o.done ? ' is-done' : '') + (o.drop ? ' is-drop' : '') + '"><header class="sdk-board-head"><h3 class="sdk-board-title"><button type="button" class="sdk-board-fold" aria-expanded="' + (o.folded ? 'false' : 'true') + '"><span class="ic sdk-board-chevron" aria-hidden="true">' + fa('chevron-right') + '</span><span class="sdk-board-label">' + label + '</span>' + (o.done ? '<span class="sdk-board-done"><span class="ic" aria-hidden="true">' + fa('check') + '</span><span class="sdk-board-sr">Counts as done</span></span>' : '') + '<span class="sdk-board-count">' + count + '</span></button></h3>' + (o.folded ? '' : '<button type="button" class="sdk-icon-btn btn-quiet btn-small sdk-board-add" aria-label="Add to ' + label + '"><span class="ic" aria-hidden="true">' + fa('plus') + '</span></button><button type="button" class="sdk-icon-btn btn-quiet btn-small sdk-board-colmore" aria-haspopup="menu" aria-label="More: ' + label + '"><span class="ic" aria-hidden="true">' + fa('ellipsis-vertical') + '</span></button>') + '</header>' + (o.folded ? '' : '<ul class="sdk-board-list" role="list" aria-label="' + label + ', ' + count + '">' + cards + '</ul>') + '</section>';
  F.push({
    id: 'board', group: 'Content', name: 'Board',
    desc: 'The shared board (<code>host.ui.board</code>): columns side by side, each a heading with its count, a "+" and a "...", and the module\'s cards. It knows nothing of the module\'s data and writes nothing; it reports a move. A card moves by drag, by its "..." menu, or by Alt with Left or Right; Tab crosses the board in one stop. A folded column is a narrow strip. A drag over a column shows as <code>.is-drop</code>. When the board itself is 640 px wide or less the columns stack and done ones start folded. With the <code>rows</code> option the headings are drawn once and held, each row has a full-width heading, and a card stays in its row (see the live board with rows).',
    variants: [
      { wide: true, n: 'Board .sdk-board', ctx: 'host', sel: '.sdk-board', html: '<div class="sdk-board" role="group" aria-label="Plan board"><div class="sdk-board-body">' + bdCol('Now', 2, bdCard('Write the brief') + bdCard('Book the venue')) + bdCol('Next', 1, bdCard('Plan the day')) + bdCol('Later', 0, '<li class="sdk-board-empty">Nothing here.</li>') + bdCol('Done', 1, bdCard('Send the invites'), { done: true }) + '</div></div>' },
      { wide: true, n: 'A folded column and a drop .is-drop', ctx: 'host', sel: '.sdk-board-col', html: '<div class="sdk-board"><div class="sdk-board-body">' + bdCol('Now', 1, bdCard('Write the brief'), { drop: true }) + bdCol('Next', 1, bdCard('Plan the day') ) + bdCol('Done', 3, '', { done: true, folded: true }) + '</div></div>' },
    ],
    notMounted: 'the stacked phone look and the drag itself; the live piece below draws the real thing.',
  });

  // ---- Burndown (host.ui.burndown) ----
  const bnKey = (label, kind) => '<li class="sdk-burndown-key is-' + kind + '"><span class="sdk-burndown-swatch"></span><span>' + label + '</span></li>';
  F.push({
    id: 'burndown', group: 'Content', name: 'Burndown',
    desc: 'The shared burndown (<code>host.ui.burndown</code>): what is left over time, drawn as an SVG at the width of its box. A solid step line with a dot on each step, a dashed one under it, the phases behind in their own colours, the guides (the total, its half and 0), Today, the legend and the words under it, which are also the chart\'s accessible text. It knows nothing of money or work: the module gives the numbers and the words. With nothing to draw it says the module\'s <code>empty</code> line alone.',
    variants: [
      { wide: true, n: 'Chart .sdk-burndown', ctx: 'host', sel: '.sdk-burndown', html: '<div class="sdk-burndown" style="max-width:520px"><div class="sdk-burndown-chart"><svg viewBox="0 0 520 230" width="520" height="230" role="img" aria-label="Left, from Nov 1 to Nov 30."><rect class="sdk-burndown-band" x="56" y="12" width="150" height="192"></rect><line class="sdk-burndown-grid" x1="56" x2="508" y1="12" y2="12"></line><line class="sdk-burndown-grid" x1="56" x2="508" y1="108" y2="108"></line><line class="sdk-burndown-grid" x1="56" x2="508" y1="204" y2="204"></line><line class="sdk-burndown-axis" x1="56" x2="56" y1="12" y2="204"></line><text x="50" y="16" text-anchor="end">40</text><text x="50" y="112" text-anchor="end">20</text><text x="50" y="208" text-anchor="end">0</text><text x="56" y="224">Nov 1</text><text x="508" y="224" text-anchor="end">Nov 30</text><line class="sdk-burndown-today" x1="300" x2="300" y1="12" y2="204"></line><text x="300" y="224" text-anchor="middle">Today</text><path class="sdk-burndown-line is-dashed" d="M 56 12 H 150 V 60 H 360 V 156 H 508"></path><path class="sdk-burndown-line is-solid" d="M 56 12 H 200 V 84 H 280 V 132 H 508"></path><circle class="sdk-burndown-dot" cx="200" cy="84" r="3"></circle><circle class="sdk-burndown-dot" cx="280" cy="132" r="3"></circle></svg></div><ul class="sdk-burndown-legend" aria-hidden="true">' + bnKey('Done', 'solid') + bnKey('Planned', 'dashed') + '</ul><p class="sdk-burndown-words">Left, from Nov 1 to Nov 30. 40 to start; 15 left after what is done.</p></div>' },
      { wide: true, n: 'Nothing to draw', ctx: 'host', sel: '.sdk-burndown-words', html: '<div class="sdk-burndown" style="max-width:520px"><div class="sdk-burndown-chart"></div><ul class="sdk-burndown-legend" aria-hidden="true"></ul><p class="sdk-burndown-words">Set a target to see it counted down over time.</p></div>' },
    ],
    notMounted: 'a drawing by hand; the live piece below is the real one, drawn by the SDK at its width.',
  });

  // ---- Outline (host.ui.outline, host.ui.progress) ----
  const olItem = (title, o = {}) => '<li class="sdk-outline-item' + (o.cls || '') + '"><div class="sdk-outline-row' + (o.row || '') + '">' + (o.kids ? '<button type="button" class="sdk-icon-btn btn-quiet btn-small sdk-outline-fold" aria-expanded="true" aria-label="Fold: ' + title + '"><span class="ic" aria-hidden="true">' + fa('chevron-right') + '</span></button>' : '<span class="sdk-outline-fold-gap"></span>') + '<div class="sdk-outline-content">' + title + '</div><button type="button" class="sdk-icon-btn btn-quiet btn-small sdk-outline-handle" aria-haspopup="menu" aria-label="Move: ' + title + '"><span class="ic sdk-outline-grip" aria-hidden="true">' + fa('grip-vertical') + '</span><span class="ic sdk-outline-dots" aria-hidden="true">' + fa('ellipsis-vertical') + '</span></button></div>' + (o.kids || '') + '</li>';
  F.push({
    id: 'outline', group: 'Content', name: 'Outline and progress',
    desc: 'The shared ordered, nested list (<code>host.ui.outline</code>): each entry is <code>.sdk-outline-row</code>, a fold button, the module\'s own content and a handle. The handle drags, takes the keyboard and opens the row menu; when the outline is 640px wide or less (its own width, <code>.is-stacked</code>) or on a touch screen it is a "..." and there is no dragging. A drop shows as <code>.drop-before</code>, <code>.drop-after</code> or <code>.drop-into</code> on the row under the pointer. The small bar and its words are <code>.sdk-progress-line</code> (<code>host.ui.progress</code>).',
    variants: [
      { wide: true, n: 'Outline .sdk-outline', ctx: 'host', sel: '.sdk-outline', html: '<div class="sdk-outline" role="group" aria-label="Plan" style="max-width:420px"><div class="sdk-outline-body"><ul class="sdk-outline-list sdk-outline-top">' + olItem('Book the venue') + olItem('Plan the day', { kids: '<ul class="sdk-outline-list">' + olItem('Morning walk') + olItem('Lunch') + '</ul>' }) + olItem('Send the invites') + '</ul></div></div>' },
      { wide: true, n: 'Where a drag lands', ctx: 'host', sel: '.sdk-outline-row', html: '<div class="sdk-outline" style="max-width:420px"><ul class="sdk-outline-list">' + olItem('Before this one', { row: ' drop-before' }) + olItem('Inside this one', { row: ' drop-into' }) + olItem('After this one', { row: ' drop-after' }) + olItem('Being dragged', { cls: ' dragging' }) + '</ul></div>' },
      { wide: true, n: 'Empty .sdk-outline-empty', ctx: 'host', sel: '.sdk-outline-empty', html: '<div class="sdk-outline" style="max-width:420px"><div class="sdk-outline-body"><p class="sdk-outline-empty">Nothing here yet.</p></div></div>' },
      { wide: true, n: 'Progress .sdk-progress-line', ctx: 'host', sel: '.sdk-progress-line', html: '<div style="display:grid;gap:10px;max-width:260px"><div class="sdk-progress-line"><div class="sdk-progress sdk-progress-short" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="4" aria-valuenow="2" aria-valuetext="2 of 4"><span class="sdk-progress-fill" style="--pct:50%"></span></div><span class="sdk-progress-words">2 of 4</span></div><div class="sdk-progress-line"><div class="sdk-progress sdk-progress-short" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0" aria-valuetext="0 of 0"><span class="sdk-progress-fill" style="--pct:0%"></span></div><span class="sdk-progress-words">0 of 0</span></div></div>' },
    ],
    notMounted: 'the phone look (the "..." handle) and the drag itself; the live piece below draws the real thing.',
  });

  // ---- Chips, badges and counts ----
  F.push({
    id: 'chips', group: 'Content', name: 'Chips, badges and counts',
    desc: 'A choice is <code>.sdk-chip</code> (a button; chosen with <code>aria-pressed="true"</code>) in a <code>.sdk-chips</code> row; people are <code>.sdk-chip-people</code> or the tick boxes of <code>.sdk-people</code>. A label is <code>.sdk-chip-tag</code>; one a person can take off <code>.sdk-chip-removable</code> (<code>.sdk-chip-label</code> and the <code>.sdk-chip-x</code> button); a state is <code>.sdk-status</code> with a <code>.sdk-chip-dot</code>. The tone is <code>data-tone</code>: ok, warn, danger, info, neutral. A count is <code>.sdk-badge</code>: a circle round one digit, a box with the small corner for two or more (its width decides; nothing to set). On an icon it is <code>.sdk-badge-micro</code>; a dot alone is <code>.sdk-dot</code>.',
    variants: [
      { n: 'Choice chips .sdk-chip', ctx: 'app', sel: '.sdk-chip', html: '<div class="sdk-chips" role="group" aria-label="Show"><button type="button" class="sdk-chip" aria-pressed="true">All</button><button type="button" class="sdk-chip" aria-pressed="false">' + fa('utensils') + ' Food</button><button type="button" class="sdk-chip" aria-pressed="false">Sights</button><button type="button" class="sdk-chip" aria-pressed="false" disabled>Hotels</button></div>', target: '.sdk-chip:nth-child(2)', states: ['hover', 'focus', 'active', { n: 'Chosen', attrs: { 'aria-pressed': 'true' } }] },
      { n: 'People .sdk-people', ctx: 'host', sel: '.sdk-people', html: '<div class="sdk-people" role="group" aria-label="Who"><label><input type="checkbox" checked> Ana</label><label><input type="checkbox"> Ben</label><label><input type="checkbox" checked> Mia</label></div>' },
      { n: 'People chip .sdk-chip-people', ctx: 'app', sel: '.sdk-chip-people', html: row('<button type="button" class="sdk-chip-people" aria-pressed="true">' + fa('user') + ' Ana</button><button type="button" class="sdk-chip-people" aria-pressed="false">' + fa('user') + ' Ben</button>') },
      { n: 'Tags .sdk-chip-tag, each tone', ctx: 'app', sel: '.sdk-chip-tag', html: row('<span class="sdk-chip-tag">Food</span>' + ['ok', 'warn', 'danger', 'info', 'neutral'].map((t) => `<span class="sdk-chip-tag" data-tone="${t}">${t === 'ok' ? 'Booked' : t === 'warn' ? 'Soon' : t === 'danger' ? 'Late' : t === 'info' ? 'New' : 'Draft'}</span>`).join('') + '<button type="button" class="sdk-chip-tag">' + fa('tag') + ' A tag that opens</button>', 6) },
      { n: 'Removable .sdk-chip-removable', ctx: 'app', sel: '.sdk-chip-removable', html: row('<span class="sdk-chip-removable"><span class="sdk-chip-label">Lisbon</span><button type="button" class="sdk-chip-x" aria-label="Take off Lisbon">' + fa('xmark') + '</button></span><span class="sdk-chip-removable" data-tone="info"><span class="sdk-chip-label">Porto</span><button type="button" class="sdk-chip-x" aria-label="Take off Porto">' + fa('xmark') + '</button></span>', 6) },
      { n: 'Status .sdk-status', ctx: 'app', sel: '.sdk-status', html: row(['ok', 'warn', 'danger', 'neutral'].map((t, i) => `<span class="sdk-status" data-tone="${t}"><span class="sdk-chip-dot" aria-hidden="true"></span>${['Online', 'Away', 'Offline', 'Not set'][i]}</span>`).join(''), 6) },
      { n: 'Counts .sdk-badge (one digit, two, three), .sdk-badge-micro and .sdk-dot', ctx: 'app', sel: '.sdk-badge', html: row('<span class="sdk-badge">3</span><span class="sdk-badge">12</span><span class="sdk-badge">128</span><span class="sdk-badge" data-tone="ok">2</span><span class="sdk-badge" data-tone="ok">13</span><span style="position:relative;display:inline-flex">' + fa('bell') + '<span class="sdk-badge-micro">4</span></span><span class="sdk-dot" aria-label="New"></span>', 14) },
      { n: 'In a module', ctx: 'host', sel: '.sdk-chip', html: '<div class="sdk-chips" role="group" aria-label="Show"><button type="button" class="sdk-chip" aria-pressed="true">Open</button><button type="button" class="sdk-chip" aria-pressed="false">Done</button><span class="sdk-chip-tag" data-tone="warn">2 late</span></div>' },
    ],
  });

  // ---- Avatars ----
  const ava = (size, ini, extra = '') => `<span class="sdk-avatar sdk-avatar-${size} sdk-avatar-ini"${extra}>${ini}</span>`;
  F.push({
    id: 'avatars', group: 'Content', name: 'Avatars',
    desc: 'A person\'s picture is <code>.sdk-avatar</code> holding an <code>img</code>, their first letter (<code>.sdk-avatar-ini</code>) or an icon. Sizes: 20, 24, 32 (the default), 40, 64, 96 (<code>.sdk-avatar-40</code> ...). Overlapping, <code>.sdk-avatar-stack</code>, with a <code>.sdk-badge-micro</code> for the rest.',
    variants: [
      { n: 'Sizes', ctx: 'app', sel: '.sdk-avatar', html: row(ava(20, 'A') + ava(24, 'B') + '<span class="sdk-avatar sdk-avatar-ini">C</span>' + ava(40, 'D') + ava(64, 'E') + ava(96, 'F'), 12) },
      { n: 'An icon', ctx: 'app', sel: '.sdk-avatar > i', html: row('<span class="sdk-avatar" aria-label="Guest">' + fa('user') + '</span><span class="sdk-avatar sdk-avatar-40" aria-label="The assistant">' + fa('robot') + '</span>', 12) },
      { n: 'Stack .sdk-avatar-stack', ctx: 'app', sel: '.sdk-avatar-stack', html: '<span class="sdk-avatar-stack" aria-label="Ana, Ben, Mia and 3 more">' + ava(24, 'A') + ava(24, 'B') + ava(24, 'M') + '<span class="sdk-badge-micro">3</span></span>' },
      { n: 'In a module', ctx: 'host', sel: '.sdk-avatar', html: row(ava(24, 'A') + ava(40, 'B'), 12) },
    ],
  });

  // ---- Chat ----
  const msg = (name, when, body, o = {}) => `<div class="message${o.own ? ' own' : ''}"${o.tint ? ` data-tint="${o.tint}"` : ''}${o.unsent ? ' data-unsent' : ''}><div class="message-head"><span class="message-head-side"><span class="message-portrait" aria-hidden="true">${o.icon ? fa(o.icon, 'fa-fw') : name.charAt(0)}</span><span class="message-name">${name}</span>${o.command ? `<span class="message-command">${o.command}</span>` : ''}<span class="message-dash" aria-hidden="true">–</span><span class="message-when">${when}</span></span><span class="message-head-side"><button type="button" class="message-vis" aria-label="${o.vis === 'private' ? 'Private' : 'Public'}">${o.vis || 'public'}</button></span></div><div class="message-body text">${body}</div></div>`;
  F.push({
    id: 'chat', group: 'Content', name: 'Chat messages',
    desc: 'A message is <code>.message</code> (<code>.own</code> for yours; <code>data-tint</code> colours a command\'s or the AI\'s portrait): a head <code>.message-head</code> with two <code>.message-head-side</code> zones (<code>.message-portrait</code>, <code>.message-name</code>, <code>.message-command</code>, <code>.message-when</code>; and <code>.message-vis</code>), then <code>.message-body</code>, whose text may hold links, code, a list and a <code>.message-quote</code>. The composer is the <code>textarea</code> of <code>.chat-bar</code>. public/space.js draws them.',
    variants: [
      { n: 'Messages', ctx: 'app', sel: '.message', wide: true, html: '<div class="chat"><div class="messages" style="position:static;overflow:visible">' + msg('Ana', '10:42', '<p>Shall we book the train for <b>Friday</b>? <a href="#">Timetable</a></p>') + msg('Thomas', '10:44', '<p>Yes. I can do it tonight.</p>', { own: true }) + msg('AI', '10:45', '<p class="message-quote">Which train is fastest?</p><p>The 9:00 Alfa Pendular takes 2 h 49 min.</p>', { tint: 'gold', icon: 'robot', command: '/ask', vis: 'private' }) + '</div></div>' },
      { n: 'Text in a message', ctx: 'app', sel: '.message .text', wide: true, html: '<div class="chat"><div class="messages" style="position:static;overflow:visible">' + msg('Ben', '11:02', '<p>What to bring:</p><ul><li>Passports</li><li>Chargers</li></ul><p>The code is <code>LIS-14C</code>.</p><blockquote>Bring a rain jacket.</blockquote>') + '</div></div>' },
      { n: 'Not sent .message-unsent', ctx: 'app', sel: '.message-unsent', wide: true, note: 'A message that failed to send stays at the end of the list (<code>data-unsent</code> on the <code>.message</code>: its words a step quieter), with a line at the end of its body: <code>.message-unsent-word</code> and Send again. No colour on its edge.', html: '<div class="chat"><div class="messages" style="position:static;overflow:visible">' + msg('Ana', '9:14', '<p>Meet at the museum door at ten?</p>') + msg('Mia', '9:20', '<p>Yes, see you there. I have the tickets.</p><div class="message-unsent"><span class="message-unsent-word">' + fa('circle-exclamation') + '<span>Not sent</span></span><button type="button" class="btn btn-small">' + fa('rotate-right') + '<span>Send again</span></button></div>', { own: true, unsent: true }) + '</div></div>' },
      { n: 'Composer .chat-bar', ctx: 'app', sel: '.chat-bar textarea', wide: true, html: '<div class="chat-bar" style="position:static"><textarea rows="1" placeholder="Write a message" aria-label="Write a message"></textarea></div>', target: 'textarea', states: [{ n: 'Focus', force: 'focus' }] },
    ],
  });

  // ---- The journey (status strip and phases) ----
  const band = (state, tint, name, dates, x, w, fill = 0) => `<span class="sdk-band" data-state="${state}" data-tint="${tint}" data-label="full" tabindex="0" aria-label="${name}, ${dates}" style="--x:${x}px;--w:${w}px">${fill ? `<span class="sdk-band-progress" aria-hidden="true" style="--p:${fill}px"></span>` : ''}<span class="sdk-band-name">${name}</span><span class="sdk-band-dates">${dates}</span></span>`;
  // A side by side bar (the parallel measure): public/space.js draws it with host.ui.progress's pieces in the phase's colour.
  const sideBar = (tint, icon, name, done, total, words) => `<span class="sdk-strip-bar" tabindex="0" aria-label="${name}, ${words === 'No work yet' ? 'no work yet' : `${done} of ${total} done`}. Phases" style="--tint:var(--tint-${tint})"><i class="fa-solid fa-${icon} sdk-strip-bar-icon" aria-hidden="true"></i><span class="sdk-strip-bar-name">${name}</span><span class="sdk-progress-line"><div class="sdk-progress sdk-progress-short" aria-hidden="true"><span class="sdk-progress-fill" style="--pct:${total ? Math.round((done / total) * 100) : 0}%"></span></div><span class="sdk-progress-words">${words}</span></span></span>`;
  // The pace (plan-phase-pace.md): the phase now filled by its work (.sdk-band-work, --f) with today's line (.sdk-band-progress) past it, and
  // a status label in its tone after the count; side by side each bar with today's line (host.ui.progress's .sdk-progress-today) and the
  // worst bar named in the closing block.
  const paceBand = `<span class="sdk-band" data-state="current" data-work="" data-label="full" tabindex="0" aria-label="Build, Oct 1 to 20 · day 12 of 20, now, behind by 3 days" style="--x:134px;--w:220px;--tint:var(--tint-green)"><span class="sdk-band-work" aria-hidden="true" style="--f:98px"></span><span class="sdk-band-progress" aria-hidden="true" style="--p:126px"></span><span class="sdk-band-name">Build, now</span><span class="sdk-band-dates">Oct 1 to 20 · day 12 of 20</span></span>`;
  const paceBar = (tint, icon, name, done, total, words, today) => `<span class="sdk-strip-bar" tabindex="0" aria-label="${name}, ${done} of ${total} done. Phases" style="--tint:var(--tint-${tint})"><i class="fa-solid fa-${icon} sdk-strip-bar-icon" aria-hidden="true"></i><span class="sdk-strip-bar-name">${name}</span><span class="sdk-progress-line"><div class="sdk-progress sdk-progress-short" aria-hidden="true"><span class="sdk-progress-fill" style="--pct:${Math.round((done / total) * 100)}%"></span><span class="sdk-progress-today" style="--at:${today}%"></span></div><span class="sdk-progress-words">${words}</span></span></span>`;
  const paceStrip = '<div class="sdk-strip"><span class="sdk-strip-said"><button type="button" class="sdk-strip-chip sdk-strip-phase"><span class="sdk-strip-of">Phase 2 of 3</span><span class="sdk-strip-name"><span class="sdk-strip-dot" aria-hidden="true" style="--tint:var(--tint-green)"></span><span class="sdk-strip-sentence">Build</span></span><span class="sdk-status sdk-strip-pace" data-tone="warn">Behind by 3 days</span></button></span><div class="sdk-journey" style="flex:1 1 auto;position:relative;min-width:420px">' + band('past', 'blue', 'Plan', 'Sep 1 to 30, done', 0, 130) + paceBand + band('ahead', 'gold', 'Launch', 'from Oct 21', 358, 110) + '</div><button type="button" class="sdk-strip-chip sdk-strip-close"><span class="sdk-strip-pace-row"><span class="sdk-strip-tally">4 of 9 done</span><span class="sdk-status sdk-strip-pace" data-tone="warn">Behind by 3 days</span></span><span class="sdk-strip-next">Launch in 9 days</span></button></div>';
  const paceSideStrip = '<div class="sdk-strip"><span class="sdk-strip-said"><button type="button" class="sdk-strip-chip sdk-strip-phase"><span class="sdk-strip-of">Phases</span><span class="sdk-strip-name"><span class="sdk-strip-sentence">9 of 22 done</span></span><span class="sdk-status sdk-strip-pace" data-tone="warn">Chemistry behind by 3 days</span></button></span><div class="sdk-journey" data-bars data-label="full" role="group" aria-label="Phases" style="flex:1 1 auto;min-width:160px">' + paceBar('blue', 'calculator', 'Math', 5, 8, 'On pace', 55) + paceBar('teal', 'flask', 'Chemistry', 2, 9, 'Behind by 3 days', 48) + paceBar('purple', 'book', 'English', 2, 5, 'Ahead by 2 days', 30) + '</div><button type="button" class="sdk-strip-chip sdk-strip-close"><span class="sdk-strip-pace-row"><span class="sdk-status sdk-strip-pace" data-tone="warn">Chemistry behind by 3 days</span></span><span class="sdk-strip-next">Fills as work is done</span></button></div>';
  const sideStrip = (label) => '<div class="sdk-strip"><span class="sdk-strip-said"><button type="button" class="sdk-strip-chip sdk-strip-phase"><span class="sdk-strip-of">Phases</span><span class="sdk-strip-name"><span class="sdk-strip-sentence">6 of 19 done</span></span></button></span><div class="sdk-journey" data-bars data-label="' + label + '" role="group" aria-label="Phases" style="flex:1 1 auto;min-width:160px">' + sideBar('blue', 'pen-ruler', 'Design', 4, 9, '4 of 9') + sideBar('green', 'code', 'Development', 2, 10, '2 of 10') + sideBar('teal', 'box', 'Product', 0, 0, 'No work yet') + '</div><button type="button" class="sdk-strip-chip sdk-strip-close"><span class="sdk-strip-next">Fills as work is done</span></button></div>';
  F.push({
    id: 'journey', group: 'Content', name: 'Journey: the status strip and phases',
    desc: 'The strip under a space\'s top bar: <code>.sdk-strip</code> with the label block (<code>.sdk-strip-chip.sdk-strip-phase</code>: <code>.sdk-strip-of</code>, then <code>.sdk-strip-name</code> with its <code>.sdk-strip-dot</code> and <code>.sdk-strip-sentence</code>), the segmented track <code>.sdk-journey</code> of <code>.sdk-band</code> segments (<code>data-state</code>: past, current, ahead; <code>data-kind="off"</code> with no dates; <code>.sdk-band-name</code>, <code>.sdk-band-dates</code>, <code>.sdk-band-progress</code>) and today\'s thin line (the edge of <code>.sdk-band-progress</code>), the closing block <code>.sdk-strip-close</code> (<code>.sdk-strip-tally</code>, <code>.sdk-strip-next</code>), the countdown <code>.sdk-strip-count</code>, facts <code>.sdk-strip-fact</code> and the attention chip <code>.sdk-strip-attn</code>. Under the side by side measure (<code>parallel</code>) the track is <code>.sdk-journey[data-bars]</code> of <code>.sdk-strip-bar</code> bars (<code>.sdk-strip-bar-icon</code>, <code>.sdk-strip-bar-name</code> and host.ui.progress\'s <code>.sdk-progress-line</code> in the phase\'s colour, <code>--tint</code>); <code>data-label</code> full, name (no words) or none (no names) is how they give way. The phases sheet draws <code>.sdk-phase-strip</code>. public/space.js and public/phase-sheet.js place them by measuring; this is a picture at one width.',
    variants: [
      { n: 'The strip .sdk-strip', ctx: 'app', sel: '.sdk-strip', wide: true, note: 'Wider than a phone: on a phone the strip is a slim line (the bar scrolls here).', html: '<div style="overflow-x:auto"><div style="background:var(--surface-bar-top);min-width:900px;max-width:1100px"><div class="sdk-strip"><span class="sdk-strip-said"><button type="button" class="sdk-strip-chip sdk-strip-phase"><span class="sdk-strip-of">Phase 2 of 3</span><span class="sdk-strip-name"><span class="sdk-strip-dot" aria-hidden="true"></span><span class="sdk-strip-sentence">Trip</span></span></button></span><div class="sdk-journey" style="flex:1 1 auto;position:relative;min-width:320px">' + band('past', 'blue', 'Plan', 'Oct 1 to 8, done', 0, 130) + band('current', 'gold', 'Trip, now', 'Oct 9 to 14 · day 2 of 6', 134, 190, 70) + band('ahead', 'green', 'Home', 'from Oct 15', 328, 110) + '</div><button type="button" class="sdk-strip-chip sdk-strip-close"><span class="sdk-strip-tally">3 of 5 done</span><span class="sdk-strip-next">Home in 4 days</span></button><button type="button" class="sdk-strip-chip sdk-strip-count"><span class="sdk-strip-count-n">4</span><span class="sdk-strip-count-words">days to go</span></button><span class="sdk-strip-facts"><button type="button" class="sdk-strip-chip sdk-strip-fact"><span class="sdk-strip-fact-fill" style="--p:40%"></span>' + fa('wallet') + '<span class="sdk-strip-fact-text">€320 spent</span></button></span><span class="sdk-strip-attn-slot"><button type="button" class="sdk-strip-chip sdk-strip-attn" aria-expanded="false">' + fa('bell') + '<span class="sdk-badge">2</span></button></span></div></div></div>' },
      { n: 'Side by side .sdk-strip-bar', ctx: 'app', sel: '.sdk-strip-bar', wide: true, note: 'The parallel measure: one bar per phase, its words Phases.phaseBars\'. On a phone the line is one equal segment per bar.', html: '<div style="background:var(--surface-bar-top);max-width:1000px">' + sideStrip('full') + '</div>', target: '.sdk-strip-bar', states: ['hover', 'focus'] },
      { n: 'Pace .sdk-strip-pace', ctx: 'app', sel: '.sdk-strip-pace', wide: true, note: 'A phase with dates and work: the fill is the work done, the thin line is today, and a status label in its tone says the pace after the count (Phases.paceOf: On pace and Ahead ok, Behind warn, Late danger, Done neutral). On a phone the label stands in place of "Phase 2 of 3". Side by side, each bar has today\'s line and the closing block names the worst bar.', html: '<div style="display:grid;gap:8px;overflow-x:auto"><div style="background:var(--surface-bar-top);min-width:900px;max-width:1000px">' + paceStrip + '</div><div style="background:var(--surface-bar-top);max-width:1000px">' + paceSideStrip + '</div></div>' },
      { n: 'Side by side, giving way', ctx: 'app', sel: '.sdk-journey[data-bars]', wide: true, note: 'Narrower, the words go first (<code>data-label="name"</code>), then the names (<code>none</code>); the bars stay. public/space.js picks the step by measuring.', html: '<div style="display:grid;gap:8px"><div style="background:var(--surface-bar-top);max-width:780px">' + sideStrip('name') + '</div><div style="background:var(--surface-bar-top);max-width:460px">' + sideStrip('none') + '</div></div>' },
      { n: 'Header chips .sdk-strip-chip', ctx: 'app', sel: '.sdk-strip-chip', html: '<div style="background:var(--surface-bar-top);padding:8px;display:inline-flex;gap:8px"><button type="button" class="sdk-strip-chip">' + fa('calendar') + ' 9 to 14 Oct</button><button type="button" class="sdk-strip-chip on">' + fa('wallet') + ' Budget</button></div>', target: '.sdk-strip-chip', states: ['hover', 'focus', 'active'] },
      { n: 'Phases sheet .sdk-phase-strip', ctx: 'app', sel: '.sdk-phase-strip', wide: true, note: 'public/phase-sheet.js grows each band by its days (flex-grow) and places today\'s line by <code>--at</code>.', html: '<div class="sdk-phase-strip" style="max-width:640px"><ol class="sdk-phase-bands" aria-label="The phases in order"><li class="sdk-phase-band" data-state="past" data-tint="blue" style="flex-grow:8"><span class="sdk-phase-band-label">Plan</span><span class="sdk-phase-band-span">1 to 8 Oct, 8 days</span></li><li class="sdk-phase-band" data-state="current" data-tint="gold" data-main="1" style="flex-grow:6"><span class="sdk-phase-band-label">Trip</span><span class="sdk-phase-band-span">9 to 14 Oct, 6 days</span><span class="sdk-phase-band-now">Now</span><span class="sdk-phase-today" style="--at:30%"><span class="sdk-phase-today-word">Today</span></span></li><li class="sdk-phase-band" data-state="ahead" data-tint="green" style="flex-grow:2"><span class="sdk-phase-band-label">Home</span><span class="sdk-phase-band-span">from 15 Oct</span></li><li class="sdk-phase-band" data-state="off" data-tint="purple"><span class="sdk-phase-band-label">Ideas</span><span class="sdk-phase-band-span">not scheduled</span></li></ol></div>' },
    ],
  });

  // ---- Calendar ----
  const cal = () => {
    let s = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div class="sdk-cal-dow">${d}</div>`).join('');
    const days = [28, 29, 30, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    days.forEach((d, i) => {
      const other = i < 3;
      const cls = `sdk-cal-cell${other ? ' is-other' : ''}${d === 8 ? ' is-today' : ''}${d === 10 ? ' is-selected' : ''}${d >= 3 && d <= 5 ? ' in-range' : ''}`;
      const chips = d === 2 ? '<button type="button" class="sdk-cal-event">Flight 10:30</button><button type="button" class="sdk-cal-event" data-tint="green">Dinner</button>'
        : d === 4 ? '<button type="button" class="sdk-cal-event is-environment">Holiday</button>'
          : d === 8 ? '<button type="button" class="sdk-cal-event sdk-bar-kept is-marker" data-tint="purple">' + fa('flag') + ' Trip starts</button><button type="button" class="sdk-cal-event sdk-bar-kept is-ext">Dentist</button>'
            : d === 10 ? '<button type="button" class="sdk-cal-event" data-tint="blue">Museum</button>' : '';
      s += `<div class="${cls}"${d === 8 ? ' aria-current="date"' : ''}><span class="sdk-cal-n">${d}</span><div class="sdk-cal-chips">${chips}</div>${d === 2 ? '<span class="sdk-cal-more">+2 more</span>' : ''}</div>`;
    });
    return s;
  };
  F.push({
    id: 'calendar', group: 'Content', name: 'Calendar',
    desc: 'The month is <code>.sdk-cal-grid</code> of <code>.sdk-cal-dow</code> heads and <code>.sdk-cal-cell</code> days (<code>.sdk-cal-n</code>, <code>.sdk-cal-chips</code>, <code>.sdk-cal-more</code>; <code>.is-today</code>, <code>.is-selected</code>, <code>.in-range</code>, <code>.is-other</code>). An event is <code>.sdk-cal-event</code> in its tint (<code>data-tint</code>), <code>.is-environment</code> for the environment\'s own; one kept in another calendar or a marker has the bar, <code>.sdk-bar-kept</code> (with <code>.is-ext</code>, <code>.is-marker</code>, <code>.is-past</code>). The week adds <code>.sdk-cal-week</code>; the day <code>.sdk-cal-hours</code> of <code>.sdk-cal-hour</code>; the list <code>.sdk-cal-agenda</code>; a narrow module <code>.sdk-cal-compact</code>.',
    variants: [
      { n: 'Month .sdk-cal-grid', ctx: 'host', sel: '.sdk-cal-grid', wide: true, html: '<div class="sdk-cal-grid" style="max-width:760px">' + cal() + '</div>', target: '.sdk-cal-cell:nth-child(12)', states: ['hover', 'focus'] },
      { n: 'Compact .sdk-cal-compact', ctx: 'host', sel: '.sdk-cal-compact', html: '<div class="sdk-cal-compact" style="max-width:340px"><div class="sdk-cal-grid">' + cal() + '</div></div>' },
      { n: 'Day hours .sdk-cal-hours', ctx: 'host', sel: '.sdk-cal-hours', wide: true, html: '<div class="sdk-cal-hours" style="max-width:520px"><div class="sdk-cal-allday"><span class="sdk-cal-hr">All day</span><div class="sdk-cal-chips"><button type="button" class="sdk-cal-event is-environment">Holiday</button></div></div><div class="sdk-cal-hour"><span class="sdk-cal-hr">9 AM</span><div class="sdk-cal-chips"><button type="button" class="sdk-cal-event" data-tint="blue">Walking tour</button></div></div><div class="sdk-cal-hour is-now"><span class="sdk-cal-hr">10 AM</span><div class="sdk-cal-chips"></div></div><div class="sdk-cal-hour"><span class="sdk-cal-hr">11 AM</span><div class="sdk-cal-chips"><button type="button" class="sdk-cal-event sdk-bar-kept is-ext">Call with the bank</button></div></div></div>' },
      { n: 'Agenda .sdk-cal-agenda', ctx: 'host', sel: '.sdk-cal-agenda', wide: true, html: '<div class="sdk-cal-agenda" style="max-width:560px"><button type="button" class="sdk-row sdk-bar-kept" data-tint="blue"><span class="sdk-row-meta">Fri 10:30 to 12:45</span><span class="sdk-row-main"><span class="sdk-row-title">Flight to Lisbon</span></span></button><button type="button" class="sdk-row sdk-bar-kept is-ext"><span class="sdk-row-meta">Fri 15:00</span><span class="sdk-row-main"><span class="sdk-row-title">Dentist <span class="sdk-chip-tag">Work</span></span></span></button><button type="button" class="sdk-row sdk-bar-kept is-past" data-tint="green"><span class="sdk-row-meta">Thu 20:00</span><span class="sdk-row-main"><span class="sdk-row-title">Dinner</span></span></button></div>' },
    ],
  });

  // ---- Markers ----
  F.push({
    id: 'markers', group: 'Content', name: 'Markers',
    desc: 'A marker is a moment on a day (a check-in, a deadline). Three forms, all in the marker\'s colour (<code>--marker</code>): a line in the day, <code>.sdk-mk-line</code> (<code>.sdk-mk-ic</code>, <code>.sdk-mk-when</code>, <code>.sdk-mk-label</code>, <code>.sdk-mk-note</code>); a tag in a card\'s head, <code>.sdk-mk-tag</code>; and a time block, the row <code>.sdk-mk-row</code> (<code>.sdk-mk-time</code>, <code>.sdk-mk-len</code>). <code>.sdk-mk-legend</code> names them.',
    variants: [
      { n: 'Line .sdk-mk-line', ctx: 'host', sel: '.sdk-mk-line', wide: true, html: '<div style="display:grid;gap:8px;max-width:520px"><div class="sdk-mk-line" style="--marker:var(--tint-purple)"><span class="sdk-mk-ic">' + fa('hotel') + '</span><span class="sdk-mk-when">15:00</span><span class="sdk-mk-label">Check in</span><span class="sdk-mk-note">Hotel Avenida</span></div><button type="button" class="sdk-mk-line" style="--marker:var(--tint-red)"><span class="sdk-mk-ic">' + fa('flag-checkered') + '</span><span class="sdk-mk-label">Trip ends</span></button></div>', target: 'button', states: ['hover', 'focus'] },
      { n: 'Tag .sdk-mk-tag', ctx: 'host', sel: '.sdk-mk-tag', html: row('<button type="button" class="sdk-mk-tag" style="--marker:var(--tint-purple)">' + fa('hotel') + '<span class="sdk-mk-label">Check in</span></button><button type="button" class="sdk-mk-tag" style="--marker:var(--tint-teal)">' + fa('plane') + '<span class="sdk-mk-label">Fly home</span></button>', 6), target: '.sdk-mk-tag', states: ['hover', 'focus', 'disabled'] },
      { wide: true, n: 'Time block .sdk-mk-row', ctx: 'host', sel: '.sdk-mk-row', html: '<div class="sdk-list" style="max-width:420px"><article class="sdk-row sdk-mk-row" style="--marker:var(--tint-gold)"><span class="sdk-card-icon">' + fa('mug-hot') + '</span><span class="sdk-row-main"><span class="sdk-row-title">Coffee break</span><span class="sdk-row-sub">Rest before the museum</span></span><span class="sdk-row-meta sdk-mk-len">30 min</span></article></div>' },
    ],
  });

  // ---- Day cards ----
  F.push({
    id: 'days', group: 'Content', name: 'Day cards and day chips',
    desc: 'A day of a trip is <code>.sdk-card.sdk-day</code>, its head <code>.sdk-day-head</code> (the date block <code>.sdk-day-date</code>, <code>.sdk-day-main</code> with the title, a <code>.sdk-day-labels</code> row of marker tags, <code>.sdk-day-actions</code>); at the end of the label row a day\'s weather, <code>.sdk-day-weather</code> (<code>host.ui.dayWeather</code>: the icon and the high and low, <code>data-state="past"</code> dimmer, on a phone the icon and the high; a press opens its popover, <code>.sdk-day-weather-pop</code>); the day being looked at is <code>.is-current</code>. An empty day offers <code>.sdk-day-empty</code>. Days run along <code>.sdk-daystrip</code> as <code>.sdk-daychip</code> buttons (<code>.is-today</code>, <code>aria-current="true"</code>, <code>.is-empty</code>, <code>.sdk-daychip-dot</code>); days with nothing between are <code>.sdk-daygap</code> with <code>.sdk-gapcount</code>. The Planner draws them.',
    variants: [
      { n: 'Day card .sdk-day', ctx: 'mod:travel', sel: '.sdk-day', wide: true, html: '<section class="sdk-card sdk-day is-current" style="max-width:560px"><div class="sdk-day-head"><div class="sdk-day-date"><b>10</b><span>Oct</span></div><div class="sdk-day-main"><h2 class="sdk-card-title">Day 2, Lisbon</h2><p class="sdk-card-sub">3 plans, 1 marker</p><div class="sdk-day-labels"><button type="button" class="sdk-mk-tag" style="--marker:var(--tint-purple)">' + fa('hotel') + '<span class="sdk-mk-label">Check in</span></button><button type="button" class="sdk-day-weather" data-state="forecast" aria-haspopup="menu" aria-expanded="false" aria-label="Forecast: light rain, high 18, low 9, 40 percent chance of rain" data-tip="Forecast: light rain, high 18, low 9, 40 percent chance of rain"><span class="ic" aria-hidden="true">' + fa('cloud-showers-heavy') + '</span><span class="sdk-day-weather-high" aria-hidden="true">18°</span><span class="sdk-day-weather-low" aria-hidden="true"> / 9°</span></button></div></div><div class="sdk-day-actions"><button type="button" class="btn btn-small sdk-day-add" aria-label="Add to this day">' + fa('plus') + ' <span class="sdk-day-add-word">Add</span></button><button type="button" class="sdk-icon-btn btn-quiet btn-small" aria-label="Day menu">' + fa('ellipsis-vertical') + '</button></div></div></section>' },
      { n: 'Weather .sdk-day-weather', ctx: 'mod:travel', sel: '.sdk-day-weather', wide: true, html: '<div class="sdk-day-labels">' + '<button type="button" class="sdk-day-weather" data-state="forecast" aria-haspopup="menu" aria-expanded="false" aria-label="Forecast: light rain, high 18, low 9, 40 percent chance of rain" data-tip="Forecast: light rain, high 18, low 9, 40 percent chance of rain"><span class="ic" aria-hidden="true">' + fa('cloud-showers-heavy') + '</span><span class="sdk-day-weather-high" aria-hidden="true">18°</span><span class="sdk-day-weather-low" aria-hidden="true"> / 9°</span></button>' + '<button type="button" class="sdk-day-weather" data-state="forecast" aria-haspopup="menu" aria-expanded="false" aria-label="Forecast: clear sky, high 24, low 15" data-tip="Forecast: clear sky, high 24, low 15"><span class="ic" aria-hidden="true">' + fa('sun') + '</span><span class="sdk-day-weather-high" aria-hidden="true">24°</span><span class="sdk-day-weather-low" aria-hidden="true"> / 15°</span></button>' + '<button type="button" class="sdk-day-weather" data-state="past" aria-haspopup="menu" aria-expanded="false" aria-label="What it was: cloudy, high 12, low 6" data-tip="What it was: cloudy, high 12, low 6"><span class="ic" aria-hidden="true">' + fa('cloud') + '</span><span class="sdk-day-weather-high" aria-hidden="true">12°</span><span class="sdk-day-weather-low" aria-hidden="true"> / 6°</span></button>' + '</div>', target: '.sdk-day-weather', states: ['hover', 'focus'] },
      { n: 'Empty day .sdk-day-empty', ctx: 'mod:travel', sel: '.sdk-day-empty', html: '<button type="button" class="sdk-day-empty" style="min-width:260px">Nothing planned. Add something</button>', states: ['hover', 'focus'] },
      { n: 'Day chips .sdk-daystrip', ctx: 'mod:travel', sel: '.sdk-daychip', wide: true, html: '<div class="sdk-daystrip"><button type="button" class="sdk-daychip"><span>Fri</span><b>9</b><span class="sdk-daychip-dot" aria-hidden="true"></span></button><button type="button" class="sdk-daychip is-today" aria-current="true"><span>Sat</span><b>10</b><span class="sdk-daychip-dot" aria-hidden="true"></span></button><button type="button" class="sdk-daychip"><span>Sun</span><b>11</b></button><button type="button" class="sdk-daychip is-empty"><span>Mon</span><b>12</b></button><div class="sdk-daygap"><span class="sdk-gapcount">3</span><span>days</span></div><button type="button" class="sdk-daychip"><span>Fri</span><b>16</b></button></div>', target: '.sdk-daychip:nth-child(3)', states: ['hover', 'focus', 'active'] },
    ],
  });

  // ---- A space's card and deck (plan-left-nav-cards.md; public/space-card.js draws them, the live pieces below call it) ----
  const PIC = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 28'%3E%3Crect width='28' height='28' fill='%23c9a46a'/%3E%3Ccircle cx='14' cy='11' r='5' fill='%23fff'/%3E%3Crect x='6' y='19' width='16' height='9' rx='4' fill='%23fff'/%3E%3C/svg%3E";
  const SC_TONES = ['gold', 'blue', 'green', 'teal', 'purple', 'red', 'orange', 'pink'];
  F.push({
    id: 'spacecard', group: 'Content', name: 'A space\'s card and deck',
    desc: 'How the left column shows the spaces a person belongs to (the Projects of a travel template). A space that needs the person, or has a call live, is a full cover card (<code>.sdk-space-card</code>: <code>-link</code>, <code>-cover</code>, <code>-icon</code> (the icon from the admin\'s icon list, drawn with the list\'s own classes: a brand or regular icon is not forced to solid; a large faint picture, 62px, the tone at 32%, bleeding off the 64px cover\'s right edge behind the count at its top left and the name at its foot; no small corner icon, and no mark on an open cover), <code>-count</code>, <code>-name</code>, <code>-body</code>, <code>-line</code>, <code>.sdk-space-here</code>, with the shared <code>.sdk-badge-micro</code>, <code>.sdk-dot</code> and <code>.sdk-avatar</code> stack for the count, the green dot and the faces); every other space is a row of the deck (<code>.sdk-space-deck</code> with <code>.sdk-space-deck-row</code>: <code>-link</code>, <code>-text</code>, <code>-name</code>, <code>-line</code>, <code>-dot</code>), overlapping tinted rows, the first shown in full; the row the pointer or focus reaches (or one tap) is shown in full too (<code>.is-shown</code>, <code>showDeckRow</code>): the rows lying over it move down just far enough to uncover it, the rows above it do not move and the others stay stacked. Both are drawn by <code>public/space-card.js</code> from plain data (<code>drawSpaces</code>, <code>drawSpaceCard</code>, <code>drawSpaceDeck</code>, <code>drawSpaceMark</code>); nothing draws one by hand. A space\'s colour is one of the eight tones, named by <code>data-tone</code> on the card, row or mark, never an inline colour. The tokens: <code>--space-tone</code> (the tint), <code>--space-cover</code> (the tone at 18% over the card: a cover card\'s cover and a deck row), <code>--text-on-tone</code>, <code>--nav-card-shadow</code> and <code>--nav-card-lift</code> (system.css). Colour is a cover, a tinted row or a filled mark only: no coloured edge, border or ring. Light and dark are the buttons at the top of the page; the live examples below draw both the open column (248px) and the folded one (56px). The product\'s left column draws its spaces with these: out of a space, the cover cards for spaces that need the person or have a call live, then the deck headed Other (the plural space word); the column has no card holding cards: the Today area is a slightly tinted band (the wash ink at 14% over the page) with a 1px divider under it, holding one white card with your places, a divider and the All row with its "N need you" mark last, in the same place in and out of a space (out of a space it is the row selected, not Today, and a press shows Home\'s cards; in a space a press opens the full list in place, selected while open); the projects\' area is on the page colour with every card and the deck straight on it, and the foot is a white card at the bottom; in a space, the space\'s own card (the same cover, then its line with the menu button holding Leave at its end, then its workspaces) sits on the projects\' area; out of a space, New sits in the foot beside the fold button (<code>public/space-nav.js</code>, <code>drawSpaceDeckRow</code> for one deck row). From 30 spaces the column draws Find first on the projects\' area: the shared Search field (<code>.sdk-search</code>, placeholder \"Find among N\"), filtering the cards and the deck by name as you type; with no match a line says \"No project matches\"; Escape or the field\'s clear button restores them; the order does not move while the field has focus; not drawn folded. On a phone the same column is the drawer the top bar\'s menu button opens (<code>columnDrawer</code> in <code>public/left-column.js</code>), the drawer\'s full width and never folded: one tap shows a deck row in full, a tap on a row shown in full opens that space, and every control there is at least 44px on a touch screen; Leave is the space card\'s menu there too, and the phone menu lists no spaces of its own.',
    variants: [
      { n: 'The mark .sdk-space-mark', ctx: 'app', sel: '.sdk-space-mark', note: 'The space\'s picture where it has one, else its first letter (a leading "The " skipped) in Fraunces bold on its tone, with <code>--text-on-tone</code>. 28px; <code>-sm</code> is 22px (a deck row), <code>-lg</code> 34px (the cover card in a project, the folded column). The eight tones, then a picture.',
        html: row(SC_TONES.map((t, i) => '<span class="sdk-space-mark" data-tone="' + t + '">' + 'KLSCPAWG'[i] + '</span>').join('') + '<span class="sdk-space-mark"><img src="' + PIC + '" alt=""></span>', 8) },
      { n: 'Mark sizes', ctx: 'app', sel: '.sdk-space-mark-lg', html: row('<span class="sdk-space-mark sdk-space-mark-sm" data-tone="teal">C</span><span class="sdk-space-mark" data-tone="teal">C</span><span class="sdk-space-mark sdk-space-mark-lg" data-tone="teal">C</span>', 12) },
      { n: 'Folded: badge and dot', ctx: 'app', sel: '.sdk-space-mark-badge', note: 'Only in the 56px column the count and the green "someone is here" dot sit on the mark; open, they are words on the card.',
        html: '<ul class="sdk-space-covers is-folded" style="flex-direction:row;gap:16px;padding:8px 8px 4px;background:var(--surface-card);border-radius:var(--radius-large);width:fit-content"><li class="sdk-space-card" data-tone="orange"><span class="sdk-space-card-cover"><span class="sdk-space-mark" data-tone="orange">K<span class="sdk-badge-micro sdk-space-mark-badge">2</span></span></span></li><li class="sdk-space-card" data-tone="purple"><span class="sdk-space-card-cover"><span class="sdk-space-mark" data-tone="purple">S<span class="sdk-badge-micro sdk-space-mark-badge">1</span><span class="sdk-dot sdk-space-mark-dot"></span></span></span></li></ul>' },
    ],
  });

  // ---- The live SDK pieces: mounted by the real public/sdk/host.js (ds.js draws them) ----
  window.DS_LIVE = [
    {
      id: 'live-pickers', block: 'pickers', name: 'Live: date picker, kind picker, currency list', height: 330,
      desc: 'Mounted by the real SDK on plain fields, as a module\'s script does. Click a field\'s button to open it.',
      title: 'Live pickers',
      body: `<div class="dsf-live"><form class="sdk-form" onsubmit="return false">
        <div class="sdk-form-row">
          <label class="sdk-field sdk-m"><span class="sdk-label">Day</span><input type="date" id="d1" value="2026-10-09"><span class="sdk-hint"></span></label>
          <label class="sdk-field sdk-m"><span class="sdk-label">Currency</span><select id="currency1"></select><span class="sdk-hint"></span></label>
          <div class="sdk-field sdk-full"><span class="sdk-label">Kind</span><div id="f-types"></div></div>
        </div></form></div>`,
      script: `
        var inp = document.getElementById('d1'); host.ui.datePicker(inp, { clearable: true });
        host.ui.currencySelect(document.getElementById('currency1'), { value: 'USD' });
        host.ui.kindPicker(document.getElementById('f-types'), { label: 'What is it', value: 'sight', groups: [
          { label: 'Places', options: [{ id: 'sight', label: 'Sight', icon: 'landmark', color: '#c47a2c', words: 'sight' }, { id: 'food', label: 'Food and drink', icon: 'utensils', color: '#2c7ac4', words: 'food' }] },
          { label: 'Getting about', options: [{ id: 'flight', label: 'Flight', icon: 'plane', color: '#7a2cc4', words: 'flight' }] }] });`,
    },
    {
      id: 'live-datepicker-open', block: 'pickers', name: 'Live: date picker, open', height: 330, title: 'Live date picker, open',
      desc: 'The month (.sdk-dp) opened under a field.',
      body: '<div class="dsf-live"><form class="sdk-form" onsubmit="return false"><div class="sdk-form-row"><label class="sdk-field sdk-m"><span class="sdk-label">Departure day</span><input type="date" id="d2" value="2026-10-14"><span class="sdk-hint"></span></label></div></form></div>',
      script: `host.ui.datePicker(document.getElementById('d2'), { clearable: true }); var b = document.querySelector('.sdk-datefield .sdk-icon-btn'); if (b) b.click();`,
    },
    {
      id: 'live-colour', block: 'pickers', name: 'Live: colour picker, open', height: 620, title: 'Live colour picker, open',
      desc: 'host.ui.colorField on two inputs, the first opened: Fill keeps an opacity; Row colour keeps the colour only (opacity: false), so its picker has no Opacity. The button opens host.ui.colorPicker under itself and shows the answer. Its swatches are the person\'s own grid when this page can reach it, else the 24 starting colours with no "+". Recent shows once a colour has been chosen here. The picker is placed inside this frame, as it is inside a module.',
      body: `<div class="dsf-live" style="min-height:580px"><form class="sdk-form" onsubmit="return false">
        <div class="sdk-form-row">
          <label class="sdk-field sdk-m"><span class="sdk-label">Fill</span><input type="text" id="c1" value="#1e5fd0"><span class="sdk-hint"></span></label>
          <label class="sdk-field sdk-m"><span class="sdk-label">Row colour</span><input type="text" id="c2" value="#008080"><span class="sdk-hint"></span></label>
        </div></form>
        <div class="dsf-row"><button type="button" class="btn" id="cb">Choose a colour</button><p id="cb-out" aria-live="polite"></p></div></div>`,
      script: `
        var fill = host.ui.colorField(document.getElementById('c1'), { opacity: 80 });
        host.ui.colorField(document.getElementById('c2'), { opacity: false });
        var b = document.getElementById('cb'); var out = document.getElementById('cb-out');
        b.addEventListener('click', function () { host.ui.colorPicker({ anchor: b, label: 'Colour' }).then(function (a) { out.textContent = a ? a.color + ', opacity ' + a.opacity + ' percent' : 'Nothing chosen'; }); });
        fill.open();`,
    },
    {
      id: 'live-menu', block: 'menus', name: 'Live: host.menu.show (the module menu and its flyout)', height: 330, title: 'Live menu',
      desc: '.sdk-menu, opened by host.menu.show on a button, with a category that opens a flyout, a separator, a heading, a danger row and a disabled one.',
      body: '<div class="dsf-live"><div class="dsf-row"><button type="button" class="btn" id="mb">Open the menu</button><button type="button" class="sdk-icon-btn btn-quiet btn-small" id="mm" aria-label="More"></button></div></div>',
      script: `
        host.ui.moreButton(document.getElementById('mm'), { label: 'More' });
        var open = function () { host.menu.show({ id: 'ds-menu', anchor: document.getElementById('mb'), items: [
          { label: 'Edit', icon: 'pen' }, { label: 'Duplicate', icon: 'copy', hint: 'Makes a copy beside it' },
          { label: 'Move to', icon: 'arrow-right', items: [{ label: 'Day 1' }, { label: 'Day 2' }, { label: 'Unscheduled' }] },
          { separator: true }, { heading: 'Danger' }, { label: 'Not now', disabled: true }, { label: 'Delete', icon: 'trash', danger: true }] }); };
        document.getElementById('mb').addEventListener('click', open); open();
        setTimeout(function () { var c = document.querySelector('.sdk-menu-category'); if (c) c.dispatchEvent(new MouseEvent('click', { bubbles: true })); }, 400);`,
    },
    {
      id: 'live-outline', block: 'outline', name: 'Live: outline, progress and people picker', height: 420, title: 'Live outline',
      desc: 'host.ui.outline, host.ui.progress and host.ui.peoplePicker mounted by the real SDK. Drag a handle, or press Enter on one for its menu; Alt and the arrow keys move the focused entry. This page writes the moves itself, as a module would.',
      body: '<div class="dsf-live"><div id="ol"></div><div id="ol-pg" style="margin-top:12px"></div><div id="ol-who" style="margin-top:12px"></div></div>',
      script: `
        var data = [
          { id: 'a', order: 'G', title: 'Book the venue' },
          { id: 'b', order: 'V', title: 'Plan the day' },
          { id: 'c', order: 'G', parent: 'b', title: 'Morning walk', done: true },
          { id: 'd', order: 'V', parent: 'b', title: 'Lunch' },
          { id: 'e', order: 'k', title: 'Send the invites', done: true }];
        var pg = host.ui.progress(document.getElementById('ol-pg'), { done: 0, total: 0 });
        var draw = function () { var r = host.util.rollup(data); pg.set(r.b || { done: 0, total: 0 }); ol.set(data); };
        var ol = host.ui.outline(document.getElementById('ol'), { entries: data, name: 'Plan',
          title: function (x) { return x.title; },
          onMove: function (m) { data = data.map(function (x) { return x.id === m.id ? Object.assign({}, x, { parent: m.parent || undefined, order: m.order }) : x; }); draw(); } });
        draw();
        host.ui.peoplePicker(document.getElementById('ol-who'), { people: [{ key: 'mia', name: 'Mia' }, { key: 'sam', name: 'Sam' }], value: ['mia'] });`,
    },
    {
      id: 'live-board', block: 'board', name: 'Live: board', height: 520, title: 'Live board',
      desc: 'host.ui.board mounted by the real SDK. Drag a card to another column, open its "..." menu for Move to, or focus a card and press Alt with Left or Right; fold a column; press the + . This page writes the moves itself, as a module would. Narrow the board to 640 px to see the stacked sections.',
      body: '<div class="dsf-live"><div id="bd"></div></div>',
      script: `
        var cols = [{ id: 'inbox', label: 'Inbox', color: '#2f6cbf' }, { id: 'now', label: 'Now', color: '#f2d675' }, { id: 'next', label: 'Next' }, { id: 'done', label: 'Done', done: true, color: '#1f3a2e' }];
        var data = [
          { id: 'a', column: 'inbox', title: 'Write the brief', day: 'Fri', late: true },
          { id: 'b', column: 'now', title: 'Plan the day', day: 'Sat' },
          { id: 'c', column: 'now', title: 'Book the venue and the caterer for the whole weekend', day: 'No date' },
          { id: 'd', column: 'next', title: 'Send the invites', day: 'Mon' },
          { id: 'e', column: 'done', title: 'Pick a date', day: 'Done' }];
        var n = 0;
        var bd = host.ui.board(document.getElementById('bd'), { columns: cols, cards: data, name: 'Plan board', foldKey: 'ds-board',
          card: function (k, el) {
            var t = document.createElement('div'); t.textContent = k.title; el.appendChild(t);
            var m = document.createElement('div'); m.className = 'sdk-hint'; m.textContent = k.day + (k.late ? ', Late' : ''); el.appendChild(m);
          },
          menu: function () { return [{ label: 'Edit', icon: 'pen' }, { label: 'Delete', icon: 'trash', danger: true }]; },
          columnMenu: function () { return [{ label: 'Rename', icon: 'pen' }]; },
          onOpen: function () {},
          onAdd: function (id) { n += 1; data = data.concat([{ id: 'n' + n, column: id, title: 'New card ' + n, day: 'No date' }]); bd.set(data); },
          onMove: function (m) { data = data.map(function (x) { return x.id === m.id ? Object.assign({}, x, { column: m.column }) : x; }); bd.set(data); } });`,
    },
    {
      id: 'live-board-rows', block: 'board', name: 'Live: board with rows', height: 620, title: 'Live board with rows',
      desc: 'host.ui.board with the rows option, mounted by the real SDK: the column headings drawn once and held while the rows scroll, a full-width heading for each row with its count (fold it; the fold is kept), a cell\'s count only when its column is folded, and a card kept in its row. A move changes the column only: drag a card into another row\'s cell and nothing moves, and the spoken line says why (the module supplies its words). Up and Down walk the row headings and cards; Left and Right stay in the row. When the board itself is 640 px wide or less each row is a foldable group of the columns.',
      body: '<div class="dsf-live"><div id="bdr"></div></div>',
      script: `
        var cols = [{ id: 'inbox', label: 'Inbox' }, { id: 'now', label: 'Now' }, { id: 'next', label: 'Next' }, { id: 'done', label: 'Done', done: true }];
        var rows = [{ id: 'launch', label: 'Launch' }, { id: 'venue', label: 'Venue' }, { id: 'food', label: 'Food' }];
        var data = [
          { id: 'a', column: 'inbox', row: 'launch', title: 'Write the brief' },
          { id: 'b', column: 'now', row: 'launch', title: 'Plan the day' },
          { id: 'c', column: 'next', row: 'venue', title: 'Book the venue and the caterer for the whole weekend' },
          { id: 'd', column: 'done', row: 'launch', title: 'Pick a date' },
          { id: 'e', column: 'now', row: 'venue', title: 'Visit the hall' },
          { id: 'f', column: 'inbox', title: 'Buy a gift' }];
        var bdr = host.ui.board(document.getElementById('bdr'), { columns: cols, cards: data, rows: rows, name: 'Plan board by milestone', foldKey: 'ds-board-rows',
          labels: { noRow: 'No milestone', otherRow: 'Change the milestone in Edit.' },
          card: function (k, el) { var t = document.createElement('div'); t.textContent = k.title; el.appendChild(t); },
          menu: function () { return [{ label: 'Edit', icon: 'pen' }]; },
          onAdd: function () {},
          onMove: function (m) { data = data.map(function (x) { return x.id === m.id ? Object.assign({}, x, { column: m.column }) : x; }); bdr.set(data); } });`,
    },
    {
      id: 'live-burndown', block: 'burndown', name: 'Live: burndown', height: 340, title: 'Live burndown',
      desc: 'host.ui.burndown mounted by the real SDK: two series (Done, solid with a dot on each step; Planned, dashed), three phases behind it in their own colours, Today and the words under it. It runs from three weeks ago to three weeks ahead, so Today is always in it. Narrow the box under 400 px and it draws again, shorter.',
      body: '<div class="dsf-live"><div id="bn" style="max-width:720px"></div></div>',
      script: `
        var dayOf = function (k) { var d = new Date(); d.setDate(d.getDate() + k); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
        host.ui.burndown(document.getElementById('bn'), {
          total: 40, from: dayOf(-21), to: dayOf(21), format: function (n) { return n + ' pts'; },
          series: [
            { id: 'done', label: 'Done', kind: 'solid', points: [{ day: dayOf(-21), left: 40 }, { day: dayOf(-14), left: 34 }, { day: dayOf(-9), left: 27 }, { day: dayOf(-3), left: 22 }] },
            { id: 'planned', label: 'Planned', kind: 'dashed', points: [{ day: dayOf(-21), left: 40 }, { day: dayOf(-12), left: 30 }, { day: dayOf(0), left: 21 }, { day: dayOf(10), left: 8 }, { day: dayOf(18), left: 0 }] }],
          bands: [
            { label: 'Planning', color: '#4f7cc4', start: dayOf(-30), end: dayOf(-8), dated: true },
            { label: 'Building', color: '#3f9a6b', start: dayOf(-7), end: dayOf(12), dated: true },
            { label: 'Launch', color: '#c4734f', start: dayOf(13), dated: true }],
          words: 'Left, from three weeks ago to three weeks ahead. 40 pts to start; 22 pts left after what is done; 0 left if all planned work is done.',
          empty: 'Nothing to count down yet.' });`,
    },
    {
      id: 'live-weather', block: 'days', name: 'Live: a day\'s weather (host.ui.dayWeather)', height: 470, title: 'Live day weather',
      desc: 'host.ui.dayWeather mounted by the real SDK in each day\'s label row, one day per state the weather route answers. Only Forecast and What it was draw; Too far ahead, No place, Not available and Weather off draw nothing, so their label rows hold only the marker. The first day\'s popover is open (host.menu.show). At a phone width each shows the icon and the high only.',
      body: '<div class="dsf-live"><div id="wx" style="display:grid;gap:10px;max-width:560px"></div></div>',
      script: `
        var answer = { configured: true, credit: '', units: 'c', days: {
          '2026-12-03': { state: 'forecast', code: 'rain', words: 'Light rain', high: 18, low: 9, rain: 40 },
          '2026-12-04': { state: 'forecast', code: 'partly', words: 'Partly cloudy', high: 21, low: 12, rain: 10 },
          '2026-11-20': { state: 'past', code: 'snow', words: 'Light snow', high: 1, low: -4, rain: null },
          '2027-01-20': { state: 'outOfRange' }, '2026-12-05': { state: 'noPlace' }, '2026-12-06': { state: 'unavailable' } } };
        var days = [['2026-12-03', 'Forecast'], ['2026-12-04', 'Forecast'], ['2026-11-20', 'What it was'], ['2027-01-20', 'Too far ahead'], ['2026-12-05', 'No place'], ['2026-12-06', 'Not available'], ['off', 'Weather off']];
        var wrap = document.getElementById('wx'); var first = null;
        days.forEach(function (d) {
          var head = document.createElement('div'); head.className = 'sdk-day-head';
          var main = document.createElement('div'); main.className = 'sdk-day-main';
          var t = document.createElement('h3'); t.className = 'sdk-card-title'; t.textContent = d[1];
          var labels = document.createElement('div'); labels.className = 'sdk-day-labels';
          var tag = document.createElement('span'); tag.className = 'sdk-mk-tag'; tag.style.setProperty('--marker', 'var(--tint-purple)'); var tl = document.createElement('span'); tl.className = 'sdk-mk-label'; tl.textContent = 'Check in'; tag.appendChild(tl); labels.appendChild(tag);
          main.appendChild(t); main.appendChild(labels); head.appendChild(main); wrap.appendChild(head);
          var w = d[0] === 'off' ? host.ui.dayWeather(labels, { day: ({ configured: false }).days }) : host.ui.dayWeather(labels, { day: answer.days[d[0]], units: answer.units, credit: answer.credit });
          if (!first && w.element) first = w.element;
        });
        setTimeout(function () { if (first) first.click(); }, 300);`,
    },
    {
      id: 'live-switch', block: 'tabs', name: 'Live: view switch, more button, toast', height: 230, title: 'Live view switch and toast',
      desc: 'host.ui.viewSwitch with an element (the toolbar form is host-drawn), host.ui.moreButton and host.ui.toast.',
      body: '<div class="dsf-live"><div class="dsf-row"><div id="vs"></div></div><div class="dsf-row"><div id="vs2"></div></div><div class="dsf-row"><button type="button" class="btn" id="tb">Show a toast</button></div></div>',
      script: `
        host.ui.viewSwitch({ id: 'a', element: document.getElementById('vs'), value: 'list', options: [{ id: 'list', label: 'List', icon: 'list' }, { id: 'month', label: 'Month', icon: 'calendar' }, { id: 'map', label: 'Map', icon: 'map' }], onChange: function () {} });
        host.ui.viewSwitch({ id: 'b', element: document.getElementById('vs2'), value: 'all', options: [{ id: 'all', label: 'All' }, { id: 'mine', label: 'Mine' }], onChange: function () {} });
        var t = function () { host.ui.toast('Saved in Places.'); }; document.getElementById('tb').addEventListener('click', t); t();`,
    },
    {
      id: 'live-editor', block: 'dialogs', name: 'Live: editor window (host.ui.editor)', height: 560, title: 'Live editor window',
      desc: 'A &lt;dialog class="sdk-editor"&gt; opened with host.ui.editor, with a form inside. The SDK adds the head and its Close button; this frame is not lifted, so a narrow width shows the phone sheet.',
      body: `<div class="dsf-live"><dialog class="sdk-editor" id="ed" aria-label="Add a place"><form class="sdk-form" onsubmit="return false"><h2>Add a place</h2>
          <label class="sdk-field sdk-full"><span class="sdk-label">Name</span><input type="text" value="Louvre" id="en"><span class="sdk-hint"></span></label>
          <div class="sdk-form-row"><label class="sdk-field sdk-m"><span class="sdk-label">Day</span><input type="date" value="2026-10-12"><span class="sdk-hint"></span></label>
          <label class="sdk-field sdk-m"><span class="sdk-label">Cost</span><input type="text" value="22" aria-invalid="true"><span class="sdk-error">Enter a number.</span></label></div>
          <div class="sdk-choice-list"><label class="sdk-choice-row"><input type="checkbox" checked><span class="sdk-choice-text"><span class="sdk-choice-label">Booked</span></span></label></div>
        </form><div class="sdk-editor-actions"><button type="button" class="btn btn-primary">Save</button><button type="button" class="btn" id="ec">Cancel</button></div></dialog></div>`,
      script: `var ed = host.ui.editor(document.getElementById('ed'), { size: 'medium', isDirty: function () { return false; } }); ed.open({}); document.getElementById('ec').addEventListener('click', function () { ed.cancel(); });`,
    },
    {
      id: 'live-moduleframe', block: 'moduleframe', name: 'Live: the module panel (createModuleFrame)', height: 420, title: 'Live module panel', ctx: 'app', module: true,
      desc: 'The real public/module-frame.js on an app page\'s stylesheets. Change the width at the top to see the toolbar fold. All of its states: the <a href="/design-system/prototype.html" target="_top">Prototype page</a>.',
      body: '<div class="dsf-live"><div id="mf-here" style="height:360px"></div></div>',
      script: `return import('/module-frame.js').then(function (m) {
        var f = m.createModuleFrame({ title: 'Packing list', icon: 'suitcase', titlebar: { add: { label: 'Add' }, actions: [{ id: 'pin', icon: 'thumbtack', label: 'Pin', placement: 'bar', on: false }], close: true },
          toolbar: [{ type: 'switch', id: 'view', label: 'View', value: 'list', options: [{ id: 'list', label: 'List', icon: 'list' }, { id: 'board', label: 'Board', icon: 'table-columns' }] }, { type: 'chips', id: 'when', label: 'Filters', options: [{ id: 'today', label: 'Today', on: true }, { id: 'flagged', label: 'Flagged' }] }, { type: 'spacer' }, { type: 'search', id: 'find', label: 'Search the list', placeholder: 'Search' }, { type: 'button', id: 'new', label: 'New', icon: 'plus', kind: 'primary' }],
          empty: { icon: 'inbox', title: 'Nothing here yet', text: 'Add the first one with New.' }, status: { text: 'Nothing yet', items: [{ text: 'Saved', icon: 'check', tone: 'ok' }] } });
        f.el.style.height = '100%'; document.getElementById('mf-here').append(f.el); });`,
    },
    // The layout picker (public/layout-picker.js; plan-layout-picker.md, step 4): an app page's piece, imported as the module
    // panel is. Not yet in the template editors (step 5) or a space's Layouts (step 6); this is where it is seen and tried.
    {
      id: 'live-layout-picker', block: 'pickers', name: 'Live: layout picker, a new layout', height: 640, title: 'Live layout picker, a new layout', ctx: 'app', module: true,
      desc: 'The real public/layout-picker.js. Step 1: pick a shape (a click goes on; the arrow keys move and pick, Enter goes on). Step 2: press an area for the shared menu, Empty first, then what that area may hold. The stacked areas of the last two shapes never offer Calendar or Maps, nor To-do here, where the Calendar is on. Save hands back { shape, areas }, shown under the bar. Change the width at the top: at 390 step 2 is one row per area.',
      body: '<div class="dsf-live"><div id="lp-new" style="height:560px"></div><p id="lp-new-out"></p></div>',
      script: `return import('/layout-picker.js').then(function (m) {
        var mods = [{ id: 'whiteboard', name: 'Whiteboard', icon: 'chalkboard', tint: 'teal' }, { id: 'goals', name: 'Goals', icon: 'bullseye', tint: 'green' }, { id: 'documents', name: 'Documents', icon: 'file-lines', tint: 'orange' },
          { id: 'todo', name: 'To-do', icon: 'list-check', tint: 'green' }, { id: 'calendar', name: 'Calendar', icon: 'calendar-days', tint: 'red' }, { id: 'maps', name: 'Maps', icon: 'map-location-dot', tint: 'pink' },
          { id: 'vault', name: 'Vault', icon: 'vault', tint: 'blue' }, { id: 'polls', name: 'Polls', icon: 'square-poll-vertical', tint: 'purple' }, { id: 'chat', name: 'Chat', icon: 'comments' }];
        var out = document.getElementById('lp-new-out');
        var p = m.createLayoutPicker({ modules: mods, onSave: function (r) { out.textContent = 'Saved: ' + JSON.stringify(r); }, onCancel: function () { p.set(null); out.textContent = 'Cancelled.'; } });
        p.el.style.height = '100%'; document.getElementById('lp-new').append(p.el); window.__layoutPicker = p; });`,
    },
    {
      id: 'live-layout-picker-edit', block: 'pickers', name: 'Live: layout picker, editing a layout', height: 640, title: 'Live layout picker, editing a layout', ctx: 'app', module: true,
      desc: 'The same piece opened on a saved layout (Education\'s, tall-split: Whiteboard; Goals above Documents), so it starts at step 2. Back goes to the shapes; a new shape keeps the modules in order where it can and says in one line what it took out. The maker\'s notice shows under an area whose module someone can\'t open (cantOpen, as step 6 will answer it): here guests can\'t open Documents, and members and guests can\'t open Goals.',
      body: '<div class="dsf-live"><div id="lp-edit" style="height:560px"></div><p id="lp-edit-out"></p></div>',
      script: `return import('/layout-picker.js').then(function (m) {
        var mods = [{ id: 'whiteboard', name: 'Whiteboard', icon: 'chalkboard', tint: 'teal' }, { id: 'goals', name: 'Goals', icon: 'bullseye', tint: 'green' }, { id: 'documents', name: 'Documents', icon: 'file-lines', tint: 'orange' },
          { id: 'todo', name: 'To-do', icon: 'list-check', tint: 'green' }, { id: 'calendar', name: 'Calendar', icon: 'calendar-days', tint: 'red' }];
        var out = document.getElementById('lp-edit-out');
        var p = m.createLayoutPicker({ modules: mods, record: { shape: 'tall-split', areas: ['whiteboard', 'goals', 'documents'] },
          cantOpen: { documents: { roles: ['guest'] }, goals: { roles: ['member', 'guest'] } },
          onSave: function (r) { out.textContent = 'Saved: ' + JSON.stringify(r); }, onCancel: function () { p.set({ shape: 'tall-split', areas: ['whiteboard', 'goals', 'documents'] }); out.textContent = 'Cancelled.'; } });
        p.el.style.height = '100%'; document.getElementById('lp-edit').append(p.el); });`,
    },
    {
      id: 'live-layout-picker-off', block: 'pickers', name: 'Live: layout picker, the maker\'s notice in a space', height: 520, title: 'Live layout picker, notices in a space', ctx: 'app', module: true,
      desc: 'The notice for each form cantOpen gives in a space (plan decisions 17 and 19): several roles (Goals), one role (Documents) and a module that is off in the space (Vault). Seen by whoever may edit the layout; nothing shows on the canvas.',
      body: '<div class="dsf-live"><div id="lp-off" style="height:460px"></div></div>',
      script: `return import('/layout-picker.js').then(function (m) {
        var mods = [{ id: 'goals', name: 'Goals', icon: 'bullseye', tint: 'green' }, { id: 'documents', name: 'Documents', icon: 'file-lines', tint: 'orange' }, { id: 'vault', name: 'Vault', icon: 'vault', tint: 'blue' }];
        var p = m.createLayoutPicker({ modules: mods, record: { shape: 'three-equal', areas: ['goals', 'documents', 'vault'] },
          cantOpen: { goals: { roles: ['member', 'guest'] }, documents: { roles: ['guest'] }, vault: { off: true } } });
        p.el.style.height = '100%'; document.getElementById('lp-off').append(p.el); });`,
    },
    {
      id: 'live-layout-picker-default', block: 'pickers', name: 'Live: layout picker, the maker\'s notice in a template', height: 520, title: 'Live layout picker, notices by default', ctx: 'app', module: true,
      desc: 'The host console\'s template editor (byDefault): the roles come from each module\'s manifest defaults, so the notice says "by default" (Goals, Documents), and a module the template names that is not installed says so (Polls).',
      body: '<div class="dsf-live"><div id="lp-default" style="height:460px"></div></div>',
      script: `return import('/layout-picker.js').then(function (m) {
        var mods = [{ id: 'goals', name: 'Goals', icon: 'bullseye', tint: 'green' }, { id: 'documents', name: 'Documents', icon: 'file-lines', tint: 'orange' }, { id: 'polls', name: 'Polls', icon: 'square-poll-vertical', tint: 'purple' }];
        var p = m.createLayoutPicker({ modules: mods, record: { shape: 'three-equal', areas: ['goals', 'documents', 'polls'] }, byDefault: true,
          cantOpen: { goals: { roles: ['guest'] }, documents: { roles: ['member', 'guest'] }, polls: { off: true } } });
        p.el.style.height = '100%'; document.getElementById('lp-default').append(p.el); });`,
    },
  ];

  // The spaces the live pieces below draw: [name, tone, icon, needs, here, line, inCall]. Their order is Today's.
  const SC_DATA = `var ALL = [['Kitchen remodel', 'orange', 'hammer', 2, 0, 'Behind by 4 days', 0], ['Linden Bakery', 'gold', 'bread-slice', 1, 1, '1 invoice late', 0], ['The Salt Crown', 'purple', 'dragon', 0, 3, 'Call live', 1],
      ['Chameleon Workshop', 'teal', 'screwdriver-wrench', 0, 2, 'Build phase', 0], ['Portugal', 'blue', 'plane', 0, 0, 'Flights Saturday', 0], ['Spring launch', 'green', 'rocket', 0, 0, 'Seen yesterday', 0],
      ['Annual report', 'red', 'chart-line', 0, 0, 'Seen 2 days ago', 0], ['Garden plan', 'green', 'seedling', 0, 0, 'Seen 3 days ago', 0], ['Wedding', 'pink', 'heart', 0, 0, 'Seen last week', 0],
      ['Book club', 'gold', 'book', 0, 0, 'Seen last week', 0], ['Website refresh', 'blue', 'globe', 0, 0, 'Seen 2 weeks ago', 0], ['Studio move', 'teal', 'truck', 0, 0, 'Seen 2 weeks ago', 0]];
    ['Harbour cafe', 'Podcast', 'Tax 2026', 'Choir', 'Lisbon offsite', 'Grant bid', 'Hiring', 'Brand kit', 'Board games', 'Cabin rebuild', 'Newsletter', 'Ceramics', 'Summer camp', 'Tour 2027', 'Photo archive', 'Recipe book', 'Volunteer day', 'Old house']
      .forEach(function (n, i) { ALL.push([n, m.TONES[(i + 3) % 8], 'folder', 0, 0, 'Seen ' + (i + 3) + ' weeks ago', 0]); });
    function plain(r, i) { return { id: 'p' + i, name: r[0], tone: r[1], icon: r[2], needs: r[3], here: r[4], faces: ['A', 'J', 'M'].slice(0, Math.min(r[4], 3)), line: r[5], inCall: !!r[6], mark: i === 4 ? PIC : '' }; }
    function mount(id, list, folded, extra) {
      var box = document.getElementById(id); var r = m.drawSpaces(list, { folded: folded, deckLabel: 'Other projects', onOpen: function () {} });
      if (r.covers) box.append(r.covers);
      if (r.deck) { if (r.covers && !folded) { var h = document.createElement('p'); h.className = 'sdk-group-head'; h.textContent = 'Other projects'; box.append(h); } box.append(r.deck); }
    }`;
  const scFrame = (n, pick) => ({
    id: 'live-spacecard-' + n, block: 'spacecard', name: 'Live: cover cards and deck, ' + n + (n === 1 ? ' project' : ' projects'), height: n === 1 ? 300 : 600, title: 'Space cards, ' + n + (n === 1 ? ' project' : ' projects'), ctx: 'app', module: true,
    desc: (n === 1 ? 'One space that needs the person: one cover card, no deck.' : n === 3 ? 'Three spaces: one needs the person (a cover card), two are quiet (a deck of two).' : n === 12 ? 'Twelve spaces. The column scrolls as one; from 12 the column draws Find above the cards (the shared Search field, \"Find among 12\"), which is not part of this example.' : 'Thirty spaces: the deck is never capped and never says "N more"; the column scrolls as one.') +
      ' Left, the open column (248px); right, the folded one (56px). The first row of the deck shows in full. Hover a row, tab to it, or tap it once on a touch screen: that row alone shows in full, the rows over it move down and the rows above it stay; moving away, tabbing out, Escape or tapping elsewhere stacks it again.',
    body: '<div class="dsf-live"><div style="display:flex;gap:24px;align-items:flex-start;flex-wrap:wrap"><div id="sc-open" style="width:248px;height:' + (n === 1 ? 260 : 540) + 'px;overflow-y:auto;box-sizing:border-box;padding:8px;background:var(--surface-page);--space-ring:var(--surface-page);border-radius:var(--radius-large);scrollbar-width:thin"></div><div id="sc-fold" style="width:56px;height:' + (n === 1 ? 260 : 540) + 'px;overflow-y:auto;box-sizing:border-box;padding:6px 4px;background:var(--surface-page);--space-ring:var(--surface-page);border-radius:var(--radius-large);scrollbar-width:none"></div></div></div>',
    script: `var PIC = ${JSON.stringify(PIC)}; return import('/space-card.js').then(function (m) { ${SC_DATA}
      var idx = ${JSON.stringify(pick)}; var list = idx.map(function (i) { return plain(ALL[i], i); });
      mount('sc-open', list, false); mount('sc-fold', list, true); });`,
  });
  window.DS_LIVE.push(
    scFrame(1, [0]),
    scFrame(3, [0, 3, 4]),
    scFrame(12, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
    scFrame(30, Array.from({ length: 30 }, (_, i) => i)),
    {
      id: 'live-spacecard-states', block: 'spacecard', name: 'Live: every cover card state, and the eight tones', height: 640, title: 'Space cards, each state', ctx: 'app', module: true,
      desc: 'A cover card for a space that needs the person (a count and "N need you"), one with a call live and people here (faces and a green dot), one with a picture for its mark, one with a long name that wraps; then a card in each of the eight tones. The hover and focus look (<code>--nav-card-lift</code>) is the second column, forced.',
      body: '<div class="dsf-live"><div style="display:flex;gap:24px;align-items:flex-start;flex-wrap:wrap"><div id="sc-states" style="width:248px;box-sizing:border-box;padding:8px;background:var(--surface-page);border-radius:var(--radius-large)"></div><div id="sc-tones" style="width:248px;box-sizing:border-box;padding:8px;background:var(--surface-page);border-radius:var(--radius-large)"></div></div></div>',
      script: `var PIC = ${JSON.stringify(PIC)}; return import('/space-card.js').then(function (m) {
        var states = [
          { id: 'a', name: 'Kitchen remodel', tone: 'orange', icon: 'hammer', needs: 2, line: 'Behind by 4 days' },
          { id: 'b', name: 'The Salt Crown', tone: 'purple', icon: 'dragon', here: 3, faces: ['A', 'J', 'M'], line: 'Call live', inCall: true },
          { id: 'c', name: 'Portugal', tone: 'blue', icon: 'plane', needs: 1, here: 1, faces: ['A'], line: 'Flights Saturday', mark: PIC },
          { id: 'd', name: 'Annual general meeting and report for the whole of the year', tone: 'green', icon: 'chart-line', needs: 12, line: '12 things to read' }];
        var ul = m.drawSpaceCovers(states, { onOpen: function () {} }); document.getElementById('sc-states').append(ul);
        ul.children[0].style.boxShadow = 'var(--nav-card-lift)';
        var tones = m.TONES.map(function (t, i) { return { id: 't' + i, name: t.charAt(0).toUpperCase() + t.slice(1), tone: t, icon: 'folder', needs: 1, line: 'A ' + t + ' space' }; });
        document.getElementById('sc-tones').append(m.drawSpaceCovers(tones, { onOpen: function () {} })); });`,
    },
    {
      id: 'live-spacecard-deck', block: 'spacecard', name: 'Live: the deck at rest and with a row shown', height: 460, title: 'The deck, at rest and with a row shown', ctx: 'app', module: true,
      desc: 'The same five quiet spaces: at rest (rows 56px, each over the one above by 24px; the first row shown in full, the row after it 4px under it; only the first and the last show their second line), with the third row shown (<code>.is-shown</code>: the rows over it moved down to uncover it, the rows above it where they were), and the folded column both ways (initials overlapping). Drawn forced here; in use a row is shown on hover, focus or one tap, one at a time.',
      body: '<div class="dsf-live"><div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap"><div id="sd-rest" style="width:248px;box-sizing:border-box;padding:8px;background:var(--surface-page);--space-ring:var(--surface-page);border-radius:var(--radius-large)"></div><div id="sd-spread" style="width:248px;box-sizing:border-box;padding:8px;background:var(--surface-page);--space-ring:var(--surface-page);border-radius:var(--radius-large)"></div><div id="sd-frest" style="width:56px;box-sizing:border-box;padding:6px 4px;background:var(--surface-page);--space-ring:var(--surface-page);border-radius:var(--radius-large)"></div><div id="sd-fspread" style="width:56px;box-sizing:border-box;padding:6px 4px;background:var(--surface-page);--space-ring:var(--surface-page);border-radius:var(--radius-large)"></div></div></div>',
      script: `var PIC = ${JSON.stringify(PIC)}; return import('/space-card.js').then(function (m) { ${SC_DATA}
        var list = [3, 4, 5, 6, 7].map(function (i) { return plain(ALL[i], i); });
        list[1].needs = 0; list[2].here = 1; list[2].faces = ['A'];
        function put(id, folded, spread) { var d = m.drawSpaceDeck(list, { folded: folded, label: 'Other projects', onOpen: function () {} }); if (spread) m.showDeckRow(d, d.children[2]); document.getElementById(id).append(d); }
        put('sd-rest', false, false); put('sd-spread', false, true); put('sd-frest', true, false); put('sd-fspread', true, true); });`,
    },
  );

  window.DS_NOT_MOUNTED.push(
    'The call: the toolbar\'s meter, device lists, the video tiles and the pop-out window need LiveKit; there is none here.',
    'The module window around a running module (host.toolbar.set, host.status.set and the title bar, drawn by module-host.js): shown as a picture under "Module window".',
    'Map pins, the map\'s controls and callouts: drawn by MapLibre on a WebGL canvas.',
    'The date picker and kind picker on a phone (a sheet fixed to the screen): see the width buttons; the live ones open inside their frame.',
    'The top bar and its two zones (public/nav-bar.js): needs the signed-in app; the crumb, the icon links and the phone\'s tab bar are shown.',
    'Uploaded modules: not scanned and not shown.',
  );
})();
