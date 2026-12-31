// A space's own template (documentation/plans/plan-space-templates.md, step 3): the choice in Set up's Details tab and in
// Add <space> (public/space-add.js). The templates are the ones this environment offers (GET /api/environment/template's `choices`; the hidden
// ones are not in it). Every space records a template of its own, so there is no "same as the <environment>" choice (plan-template-modules.md,
// decision 4): a space with none to read (the server no longer has it) is shown "Pick a template" until one is chosen.
//
// The pure parts (optionList, changeQuestion) touch no document, so tools/check-nav.mjs can run them in node.
// A select's value is the template's id, '' for none.

export const NONE = '';

// The select's options: each template offered, then the template the space already has when this server no longer offers it
// (hidden or gone), so the choice always says what is in use; with none in use, "Pick a template" first. [{ value, label, description }].
export function optionList({ choices = [] } = {}, current = NONE) {
  const list = [];
  if (!current) list.push({ value: NONE, label: 'Pick a template', description: '' });
  for (const c of choices) list.push({ value: c.id, label: c.name || c.id, description: c.description || '' });
  if (current && !list.some((o) => o.value === current)) list.push({ value: current, label: current, description: '' });
  return list;
}

// The question before a space's change of template: what changes now, and that no module turns on or off, since the modules on
// are the environment's (plan-template-modules.md, decision 3). `own`: the space has phases of its own (plan-space-phases.md,
// decision 2), so it asks which phases to have: 'keep' or 'template' is the answer, false still Cancel.
export const changeQuestion = (name, word, { own = false } = {}) => {
  const title = name ? `Change this ${word('space')} to ${name}?` : `Change this ${word('space')} to the ${word('environment')}'s template?`;
  if (own) return {
    title,
    message: `Its words and ${word('module')} names change now. Nothing is deleted. This ${word('space')} has its own phases.`,
    choices: [{ id: 'keep', label: 'Keep our phases' }, { id: 'template', label: "Use the template's phases" }],
  };
  return {
    title,
    message: `Its words, phases and ${word('module')} names change now. The same ${word('module', { many: true })} stay on. Nothing is deleted.`,
    action: 'Change',
  };
};

// What this environment offers: { choices, environment: { id, name, description } | null }, or null when it cannot be read.
export async function loadTemplateChoices(api) {
  try {
    const answer = await api('GET', '/api/environment/template');
    const own = answer.template || null;
    const found = own && (answer.choices || []).find((c) => c.id === own.id);
    return { choices: answer.choices || [], environment: own ? { id: own.id, name: own.name || own.id, description: found ? found.description || '' : '' } : null };
  } catch (err) {
    return null;
  }
}

// Fill a select with the options; `current` is the chosen value.
export function fillSelect(select, loaded, current) {
  const options = optionList(loaded, current);
  select.replaceChildren(...options.map((o) => {
    const e = select.ownerDocument.createElement('option');
    e.value = o.value;
    e.textContent = o.label;
    return e;
  }));
  select.value = options.some((o) => o.value === current) ? current : NONE;
  return options;
}
