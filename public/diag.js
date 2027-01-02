// The page is measured twice, because an iPhone answers differently: as a page that scrolls, then as one that does not (as the app's
// own pages are), which it then stays as, live.
const out = document.getElementById('out');
const ruler = document.getElementById('ruler');
for (let y = 0; y < 140; y += 20) {
  const row = document.createElement('div');
  row.textContent = `${String(y).padEnd(4)}sharp or soft?    ${String(y).padEnd(4)}sharp or soft?    ${y}`;
  ruler.append(row);
}
const el = (id) => document.getElementById(id);
const h = (id) => Math.round(el(id).getBoundingClientRect().height);
const end = (id) => Math.round(el(id).getBoundingClientRect().bottom);
const pad = (id, side) => Math.round(parseFloat(getComputedStyle(el(id))[`padding${side}`]) || 0);
const inset = () => ['top', 'bottom', 'left', 'right'].map((s) => pad(`p-${s}`, s[0].toUpperCase() + s.slice(1))).join('/');
function measure() {
  const vv = window.visualViewport;
  return {
    'innerHeight': innerHeight,
    'visualViewport height': vv ? Math.round(vv.height) : '-',
    'visualViewport offsetTop': vv ? Math.round(vv.offsetTop) : '-',
    'html clientHeight': document.documentElement.clientHeight,
    '100vh': h('p-vh'),
    '100dvh': h('p-dvh'),
    '100svh': h('p-svh'),
    '100lvh': h('p-lvh'),
    '100%': h('p-pct'),
    'the app\'s page height': h('p-screen'),
    'fixed, bottom:0 ends': end('x-bottom'),
    'fixed, inset:0 height': h('x-inset'),
    'safe area t/b/l/r': inset(),
    'scrollY': Math.round(scrollY),
  };
}
let scrolling = null;
let version = '';
function paint() {
  const now = measure();
  const meta = (name) => document.querySelector(`meta[name="${name}"]`)?.content || '-';
  const line = (a, b, c) => `${String(a).padEnd(26)}${String(b).padEnd(14)}${c}`;
  out.textContent = [
    `standalone: ${matchMedia('(display-mode: standalone)').matches} / navigator ${navigator.standalone}   version ${version || '-'}`,
    `screen ${screen.width}x${screen.height}  avail ${screen.availWidth}x${screen.availHeight}  outer ${outerWidth}x${outerHeight}  dpr ${devicePixelRatio}`,
    `page asks for: ${meta('viewport').split(', ').pop()}, status bar ${meta('apple-mobile-web-app-status-bar-style')}`,
    `under the status bar: ${pad('p-top', 'Top') > 0 ? 'YES' : 'no'}`,
    '',
    line('', 'scrolling', 'still (now)'),
    ...Object.keys(now).map((k) => line(k, scrolling ? scrolling[k] : '-', now[k])),
    '',
    navigator.userAgent,
  ].join('\n');
}
function settle() {
  if (!scrolling) scrolling = measure();
  document.documentElement.classList.add('still');
  paint();
}
for (const t of ['resize', 'orientationchange']) addEventListener(t, paint);
window.visualViewport?.addEventListener('resize', paint);
window.visualViewport?.addEventListener('scroll', paint);
setInterval(paint, 500);
setTimeout(settle, 1000); // time for the phone to settle its first numbers
paint();
fetch('/api/branding').then((r) => r.json()).then((b) => { version = b.version || ''; }).catch(() => {});
