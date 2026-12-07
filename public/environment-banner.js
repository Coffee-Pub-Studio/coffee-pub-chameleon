// The owner's banner on every page of a hosted environment whose payment has lapsed (or that the host suspended):
// a line under the header saying so and when the environment goes to the free plan. Only the owner (or the host admin) sees
// it, and only on a host with environments; everyone else, and every single-environment server, costs nothing here.
// brand.js calls this once the header is drawn.
import { word } from '/words.js';
import { pageBanner, placeBanner } from '/page-banner.js';

// getMe: brand.js's one shared GET /api/me (null for a guest, who is not asked at all).
export async function mountEnvironmentBanner(getMe) {
  if (document.querySelector('.sdk-banner-wide[data-page-banner="environment"]')) return;
  const me = await getMe();
  if (!me) return;
  const env = me && me.environment;
  if (!env || !env.hosted || !(env.owner || env.hostAdmin)) return;
  let info;
  try {
    const res = await fetch('/api/environment');
    if (!res.ok) return;
    info = await res.json();
  } catch (err) {
    return;
  }
  if (info.status !== 'pastDue' && info.status !== 'suspended') return;
  const until = info.graceEndsAt ? new Date(info.graceEndsAt).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' }) : 'soon';
  const text = info.status === 'pastDue'
    ? `Payment for this ${word('environment')} is overdue. It goes to the free plan on ${until}; nothing is deleted.`
    : `This ${word('environment')} is suspended by the ${word('host')}.`;
  placeBanner(pageBanner({ key: 'environment', kind: 'danger', icon: 'circle-exclamation', text, actions: [{ label: 'Manage', href: '/admin' }] }));
}
