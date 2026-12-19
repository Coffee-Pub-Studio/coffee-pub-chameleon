// Light or dark before the first paint (GitHub #62). Loaded as a plain, blocking script in <head>, ahead of
// /theme.css, so a page never flashes the other mode: the light or dark this browser last picked (the header's
// switch, public/theme-mode.js) goes on <html data-theme-mode>. Nothing picked: no attribute, and /theme.css's
// default shows (the signed-in person's own mode, else the environment's). An external file, not an inline
// script, so a page's content security policy never has to allow inline code.
// A guest link's page (and a window it popped out) shows the environment's default mode only (plan-primary-nav.md,
// decision 5), so the remembered one is not read there.
// A booking page on a person's own website (/embed/<token>, plan-booking-pages.md step 8) follows the visitor's browser,
// light or dark, and reads no storage.
// The public page of a share link (/shared/<token>) has no one signed in: the light or dark this browser picked with the page's own
// switch, else the visitor's browser (prefers-color-scheme), and it follows that while nothing is picked (GitHub #1547). The visitor's
// pick stays in this browser; nothing is sent to the server.
try {
  if (location.pathname.startsWith('/embed/')) {
    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    const mark = () => { document.documentElement.dataset.themeMode = dark.matches ? 'dark' : 'light'; };
    mark();
    dark.addEventListener('change', mark);
  } else if (location.pathname.startsWith('/shared/')) {
    const dark = window.matchMedia('(prefers-color-scheme: dark)');
    const root = document.documentElement;
    let auto = null; // what this script last set; a pick the switch made is left alone
    const pick = () => { try { const m = localStorage.getItem('app.themeMode'); return m === 'light' || m === 'dark' ? m : null; } catch { return null; } };
    const mark = () => {
      if (auto !== null && root.dataset.themeMode !== auto) return;
      auto = pick() || (dark.matches ? 'dark' : 'light');
      root.dataset.themeMode = auto;
    };
    mark();
    dark.addEventListener('change', () => { if (!pick()) mark(); });
  } else {
    const guest = location.pathname.startsWith('/guest/') || new URLSearchParams(location.search).has('guest');
    const mode = guest ? null : localStorage.getItem('app.themeMode');
    if (mode === 'light' || mode === 'dark') document.documentElement.dataset.themeMode = mode;
  }
} catch {
  // no storage: the default mode shows
}

// A phone (the compact width class: 640px and narrower, or a touch screen held sideways at 500px tall or less; plan-phone-experience.md,
// decision 2, and host.screen's rule in public/sdk/host.js) is the top page's width, not a frame's: a module's page in a docked column
// of a desktop window is narrow too. The bars' buttons are drawn 44px on a phone (system.css, the moduleframe block), so every page,
// framed or not, follows the top page's width through <html data-phone> (GitHub #394).
{
  const COMPACT = '(max-width: 640px), (pointer: coarse) and (orientation: landscape) and (max-height: 500px)';
  try {
    const top = window.top;
    const query = top.matchMedia(COMPACT);
    const mark = () => document.documentElement.toggleAttribute('data-phone', query.matches);
    mark();
    query.addEventListener('change', mark);
  } catch {
    // the top page is not ours to read: the page's own width decides, as for any page
    const query = window.matchMedia(COMPACT);
    const mark = () => document.documentElement.toggleAttribute('data-phone', query.matches);
    mark();
    query.addEventListener('change', mark);
  }
}
