// The owner's notice that a template changed (plan-template-tab-list.md, decision 2): one line under the top bar, on Home and on Manage,
// for owners and the admin, while the environment's template has an offer open. It has one button, Review, that opens Manage's Template
// tab at the offer's panel (template-offer.js). No dismiss: it goes when the offer is applied (the server closes the offer).
// Built with the shared page banner (page-banner.js).
//
//   showTemplateBanner(template, { review }) draws, updates or removes the banner from the template record the server answers
//       (GET /api/environment/template's `template`: { name, offerOpen, appliedAt, version, appliedVersion, gone }); `review()` is the button.
//   refreshTemplateBanner({ api, review }) reads that record, for a page that does not already hold it (Home), and shows the banner.
//       Anyone who is not an owner or the admin is refused by the server (403), so nothing is drawn and nothing is said.
import { pageBanner, placeBanner, removeBanner } from '/page-banner.js';
import { templateUpdated } from '/template-offer.js';

const KEY = 'template';

// The line: "The Projects template has been updated. Review what changed." (an offer that comes with a switch, not a new version, says so).
export const templateBannerText = (t) => {
  const name = (t && (t.name || t.id)) || 'the';
  return templateUpdated(t) ? `The ${name} template has been updated. Review what changed.` : `The ${name} template has more to offer. Review what it can add.`;
};

export function showTemplateBanner(template, { review } = {}) {
  const open = Boolean(template && template.offerOpen && !template.gone);
  if (!open) { removeBanner(KEY); return null; }
  const text = templateBannerText(template);
  let banner = document.querySelector(`.sdk-banner[data-page-banner="${KEY}"]`);
  if (banner) {
    banner.querySelector('.sdk-banner-text').textContent = text;
    return banner;
  }
  banner = pageBanner({ key: KEY, id: 'template-banner', kind: 'info', icon: 'wand-magic-sparkles', text, actions: [{ label: 'Review', id: 'template-banner-review', onClick: () => review && review() }] });
  placeBanner(banner);
  return banner;
}

export async function refreshTemplateBanner({ api, review } = {}) {
  let answer = null;
  try { answer = await api('GET', '/api/environment/template'); } catch { answer = null; }
  return showTemplateBanner(answer && answer.template, { review });
}
