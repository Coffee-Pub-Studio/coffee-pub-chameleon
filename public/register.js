import { loadBranding, api } from '/brand.js';
import { birthDateField, showRefused } from '/birth-date.js';

const $ = (id) => document.getElementById(id);
const token = location.pathname.startsWith('/invite/') ? decodeURIComponent(location.pathname.split('/')[2] || '') : null;

let born = null; // the birth date, where it is asked (birth-date.js)
const refused = (text = "You can't make an account here.") => showRefused($('register'), text, { href: '/login', text: 'Back to sign in' });

async function init() {
  const branding = await loadBranding();
  if (token) {
    try {
      const { invite } = await api('GET', `/api/invites/${token}`);
      $('invite-note').hidden = false;
      $('invite-note').textContent = invite.spaces.length
        ? `You're invited to join: ${invite.spaces.join(', ')}.`
        : `You're invited to join ${branding.environmentName || 'Coffee Pub'}.`;
    } catch (err) {
      $('closed-text').textContent = err.message;
      $('register').hidden = true;
      $('closed').hidden = false;
      return;
    }
  } else if (!branding.allowRegistration) {
    $('register').hidden = true;
    $('closed').hidden = false;
    return;
  }
  if (branding.noAccount) return refused();
  born = birthDateField($('register').querySelector('button[type="submit"]'), branding, { account: true });
}
init();

$('register').addEventListener('submit', async (event) => {
  event.preventDefault();
  $('error').hidden = true;
  const body = { displayName: $('display-name').value.trim(), login: $('login-name').value.trim(), password: $('password').value, ...(born ? born.sent() : {}) };
  try {
    await api('POST', token ? `/api/invites/${token}/accept` : '/api/register', body);
    location.href = '/';
  } catch (err) {
    if (err.noAccount) return refused(err.message);
    $('error').textContent = err.message;
    $('error').hidden = false;
  }
});
