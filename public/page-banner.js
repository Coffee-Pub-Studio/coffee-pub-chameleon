// The banner at the top of a page: the SDK's one banner (.sdk-banner-wide, /sdk/system.css), built once for every page that draws
// one in script, so what it looks like and how it is placed are fixed here and nowhere else. Used by the owner's payment line
// (environment-banner.js), the template notice (template-banner.js) and a space's tabs notice (space.js).
//
//   pageBanner({ key, id, kind, icon, text, actions }) -> the element (not placed yet)
//     key      what it is, kept as data-page-banner (one banner of a key is on a page at a time)
//     id       the element's id (optional)
//     kind     'info' (default), 'ok', 'warn' or 'danger'
//     icon     a Font Awesome solid name
//     text     the line, as text (never markup)
//     actions  [{ label, id?, href?, onClick?, primary? }]: small buttons after the text; one with `href` is a link, else a button.
//              Several wrap under the text on a narrow page (the banner's own rule).
//   placeBanner(banner) puts it under the top bar, after any banner already there (so they stack in the order they were mounted).
//   removeBanner(key) takes the banner of that key away.
export function pageBanner({ key, id = '', kind = 'info', icon = 'circle-info', text = '', actions = [] } = {}) {
  const banner = document.createElement('div');
  banner.className = 'sdk-banner sdk-banner-wide';
  banner.dataset.kind = kind;
  banner.dataset.pageBanner = key;
  if (id) banner.id = id;
  banner.setAttribute('role', 'status');
  const mark = document.createElement('span');
  mark.className = 'sdk-banner-icon';
  mark.setAttribute('aria-hidden', 'true');
  const glyph = document.createElement('i');
  glyph.className = `fa-solid fa-${icon}`;
  mark.append(glyph);
  const line = document.createElement('span');
  line.className = 'sdk-banner-text';
  line.textContent = text;
  banner.append(mark, line);
  for (const a of actions) {
    const el = document.createElement(a.href ? 'a' : 'button');
    el.className = `btn btn-small sdk-banner-action${a.primary ? ' btn-primary' : ''}`;
    if (a.href) el.setAttribute('href', a.href); else el.type = 'button';
    if (a.id) el.id = a.id;
    el.textContent = a.label;
    if (a.onClick) el.addEventListener('click', a.onClick);
    banner.append(el);
  }
  return banner;
}

export function placeBanner(banner) {
  const topbar = document.querySelector('.topbar');
  if (!topbar) { document.body.prepend(banner); return; }
  let after = topbar;
  while (after.nextElementSibling && after.nextElementSibling.matches('[data-page-banner]')) after = after.nextElementSibling;
  after.after(banner);
}

export function removeBanner(key) {
  for (const b of document.querySelectorAll(`.sdk-banner[data-page-banner="${key}"]`)) b.remove();
}
