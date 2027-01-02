// "When were you born?" on the forms that let someone new in (documentation/plans/plan-minors.md, step 1): sign-up and an invite
// (register.js), someone's first sign-in and a guest from the sign-in page (login-step.js), a guest link's form (space.js), and an owner
// putting a closed account right (admin.js). The branding says whether it is
// asked (`birthDate`: 'asked', checked and not kept, or 'kept', part of the account) and whether this browser was refused today
// (`noAccount`). The server decides; this only asks.
//
//   const born = birthDateField(button, branding);   before `button` in its form; draws nothing when nothing is asked
//   born.parts                                       what it drew, to hide and show with the form's last step
//   { ...fields, ...born.sent() }                    what the request carries
//   showRefused(form, 'You can\'t make an account here.', { href, text })   in place of the form
//
// The browser's own date field and not host.ui.datePicker, which opens on a month: a birth date is years back and is typed.
export function birthDateField(before, branding, { account = false, ask = 'When were you born?', note: words } = {}) {
  if (!branding.birthDate) return { parts: [], sent: () => ({}) };
  const label = document.createElement('label');
  label.className = 'birth-date';
  const input = document.createElement('input');
  input.type = 'date';
  input.id = 'birth-date';
  input.required = true;
  input.autocomplete = 'bday';
  const now = new Date();
  input.max = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  const note = document.createElement('p');
  note.className = 'hint';
  note.id = 'birth-date-note';
  note.textContent = words ?? (account && branding.birthDate === 'kept' ? "We ask everyone. You can't change it later, so check it." : "We ask everyone, and we don't keep the date.");
  note.hidden = !note.textContent;
  input.setAttribute('aria-describedby', note.id);
  label.append(ask, input);
  before.before(label, note);
  return { parts: [label, note], sent: () => ({ born: input.value }) };
}

// The refusal, in place of what the form asked: it never says which age passes. What was typed is cleared, so Back brings none of it.
export function showRefused(form, text, link = null) {
  for (const el of [...form.children]) if (!el.matches('.brand, .version')) el.remove();
  const said = document.createElement('p');
  said.className = 'refused';
  said.tabIndex = -1;
  said.textContent = text;
  const note = document.createElement('p');
  note.className = 'hint';
  note.textContent = 'We did not keep the date you gave.';
  const parts = [said, note];
  if (link) {
    const a = document.createElement('a');
    a.href = link.href;
    a.textContent = link.text;
    const p = document.createElement('p');
    p.className = 'hint';
    p.append(a);
    parts.push(p);
  }
  const version = form.querySelector('.version');
  if (version) version.before(...parts); else form.append(...parts);
  form.hidden = false;
  said.focus();
}
