// Profile > Notices (documentation/plans/plan-added-notices.md): your own email address, confirmed by a link, and which
// notices reach your bell and your email. Each change saves at once. With no mail account here, only the bell shows.
import { api } from '/brand.js';

const $ = (id) => document.getElementById(id);
const say = (el, text, error = false) => { el.textContent = text; el.classList.toggle('error', error); };

export function mountProfileNotices() {
  const switches = [...document.querySelectorAll('input[data-notice]')];
  let state = { mailOn: false, email: null, notices: {} };

  function draw() {
    const { mailOn, email } = state;
    const confirmed = Boolean(email?.confirmed);
    $('notice-address').hidden = !mailOn && !email;
    $('notice-email-field').hidden = !mailOn;
    if (document.activeElement !== $('notice-email')) $('notice-email').value = email?.address || '';
    $('notice-email-state').textContent = !email ? 'Nothing is sent until you confirm the address.'
      : !mailOn ? email.address
        : confirmed ? 'Confirmed.' : 'Waiting for you to confirm. Open the link we sent to it.';
    $('notice-email-save').hidden = !mailOn;
    $('notice-email-again').hidden = !mailOn || !email || confirmed;
    $('notice-email-remove').hidden = !email;
    $('notice-by-email').hidden = !mailOn;
    $('notice-mail-off').hidden = mailOn;
    $('notice-mail-hint').textContent = confirmed ? 'One message for what you have not read after 10 minutes.' : 'Confirm your email address to use these.';
    for (const input of switches) {
      const byMail = input.dataset.way === 'email';
      input.checked = state.notices[input.dataset.notice]?.[input.dataset.way] !== false;
      input.disabled = byMail && !confirmed;
    }
  }

  async function read() {
    const me = await api('GET', '/api/me');
    state = { mailOn: me.mailOn === true, email: me.email || null, notices: me.notices || {} };
    draw();
  }

  async function sendAddress(address) {
    say($('notice-email-status'), '');
    for (const id of ['notice-email-save', 'notice-email-again']) $(id).disabled = true;
    try {
      state.email = (await api('PUT', '/api/me/email', { address })).email;
      $('notice-email').blur();
      draw();
      say($('notice-email-status'), state.email.confirmed ? 'Saved' : 'A link is on its way.');
    } catch (err) {
      say($('notice-email-status'), err.message, true);
      await read().catch(() => {}); // the address may be kept though the message did not go
    } finally {
      for (const id of ['notice-email-save', 'notice-email-again']) $(id).disabled = false;
    }
  }
  $('notice-email-save').addEventListener('click', () => sendAddress($('notice-email').value));
  $('notice-email').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendAddress($('notice-email').value); });
  $('notice-email-again').addEventListener('click', () => sendAddress(state.email.address));
  $('notice-email-remove').addEventListener('click', async () => {
    try {
      await api('DELETE', '/api/me/email');
      state.email = null;
      $('notice-email').value = '';
      draw();
      say($('notice-email-status'), 'Removed');
    } catch (err) {
      say($('notice-email-status'), err.message, true);
    }
  });
  for (const input of switches) {
    input.addEventListener('change', async () => {
      say($('notice-status'), '');
      try {
        state.notices = (await api('PATCH', '/api/me/notices', { [input.dataset.notice]: { [input.dataset.way]: input.checked } })).notices;
        say($('notice-status'), 'Saved');
      } catch (err) {
        say($('notice-status'), err.message, true);
      }
      draw();
    });
  }
  // The link is opened in another tab: read again on coming back.
  window.addEventListener('focus', () => { read().catch(() => {}); });
  return read();
}
