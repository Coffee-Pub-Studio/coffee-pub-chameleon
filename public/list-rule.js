// The rule for a `list` setting's rows (module.json `settings` of type "list"): the one copy the server runs (server/setting-list.js, to
// check a manifest's default and every value that is saved) and the pages run in the browser as `ListRule` (public/list-rows.js, to check
// the JSON a person pastes before anything is applied), so a paste is refused for exactly what a save would refuse.
// A row is { id, label, icon, color } and, when the list declares extra `fields`, one value for each: { key, label, type, max? } with a
// type of `text` (one line), `url` (a web address, http or https only) or `boolean` (a tick). Nothing here touches a document.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ListRule = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const ID_RE = /^[a-z][a-z0-9-]{0,29}$/;
  const ICON_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
  const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
  const FIELD_KEY_RE = /^[a-z][A-Za-z0-9]{0,23}$/;
  // Rows a list may hold: MAX_ROWS unless it declares its own `maxRows` (a whole number from 1 to MAX_ROWS_LIMIT). The ceiling keeps
  // a list of rows with no extra fields (about 300 bytes each at the very most) near 30 KB, inside the 64 KB a settings request may be.
  const MAX_ROWS = 20;
  const MAX_ROWS_LIMIT = 100;
  const MAX_FIELDS = 6;
  const FIELD_TYPES = ['text', 'url', 'boolean'];
  const FIELD_MAX_DEFAULT = 200;
  const FIELD_MAX_LIMIT = 500;
  // What a row already carries; an extra field cannot take one of these keys.
  const ROW_KEYS = ['id', 'label', 'icon', 'color', 'colour'];

  const oneLine = (s, n) => String(s == null ? '' : s).replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const slug = (s) => oneLine(s, 30).toLowerCase().normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').replace(/^[^a-z]+/, '');

  // A manifest's `fields`, made ready: [{ key, label, type, max }] (max for text and url only), or an Error with a plain sentence.
  // `where` begins the sentence ('setting "airlines"'); the caller adds its own prefix.
  function cleanFields(raw, where) {
    if (raw === undefined) return [];
    if (!Array.isArray(raw)) throw new Error(`${where} fields must be a list of { "key", "label", "type" }`);
    if (raw.length > MAX_FIELDS) throw new Error(`${where} can have at most ${MAX_FIELDS} fields`);
    const out = [];
    for (const f of raw) {
      if (!f || typeof f !== 'object' || Array.isArray(f)) throw new Error(`${where} has a field that is not { "key", "label", "type" }`);
      const key = typeof f.key === 'string' ? f.key : '';
      if (!FIELD_KEY_RE.test(key)) throw new Error(`${where} has a field key "${oneLine(key, 30)}" that must be letters and digits, starting with a lowercase letter, at most 24 long`);
      if (ROW_KEYS.includes(key)) throw new Error(`${where} field key "${key}" is one a row already has (${ROW_KEYS.filter((k) => k !== 'colour').join(', ')})`);
      if (out.some((x) => x.key === key)) throw new Error(`${where} lists the field "${key}" twice`);
      const label = oneLine(f.label, 40);
      if (!label) throw new Error(`${where} field "${key}" needs a label`);
      if (!FIELD_TYPES.includes(f.type)) throw new Error(`${where} field "${key}" needs a type: ${FIELD_TYPES.join(', ')}`);
      const field = { key, label, type: f.type };
      if (f.type === 'boolean') {
        if (f.max !== undefined) throw new Error(`${where} field "${key}" is a tick, so it takes no max`);
      } else {
        const max = f.max === undefined ? FIELD_MAX_DEFAULT : f.max;
        if (!Number.isInteger(max) || max < 1 || max > FIELD_MAX_LIMIT) throw new Error(`${where} field "${key}" max must be a whole number from 1 to ${FIELD_MAX_LIMIT}`);
        field.max = max;
      }
      out.push(field);
    }
    return out;
  }

  // The most rows this list may hold: its own `maxRows`, else MAX_ROWS.
  const rowCap = (def) => (def && Number.isInteger(def.maxRows) && def.maxRows >= 1 && def.maxRows <= MAX_ROWS_LIMIT ? def.maxRows : MAX_ROWS);

  // A manifest's `maxRows`, made ready: a whole number from 1 to MAX_ROWS_LIMIT, or undefined when the list does not declare one;
  // an Error with a plain sentence otherwise. `where` begins the sentence ('setting "airlines"'); the caller adds its own prefix.
  function cleanMaxRows(raw, where) {
    if (raw === undefined) return undefined;
    if (!Number.isInteger(raw) || raw < 1 || raw > MAX_ROWS_LIMIT) throw new Error(`${where} maxRows must be a whole number from 1 to ${MAX_ROWS_LIMIT}`);
    return raw;
  }

  // One extra field's value made to fit, or an Error saying what is wrong with it (the caller adds the row's name).
  function cleanFieldValue(field, raw) {
    if (field.type === 'boolean') {
      if (raw === undefined) return false;
      if (typeof raw !== 'boolean') throw new Error(`${field.label} must be on or off`);
      return raw;
    }
    if (raw === undefined || raw === null) return '';
    if (typeof raw !== 'string') throw new Error(`${field.label} must be text`);
    const t = field.type === 'url' ? raw.trim() : oneLine(raw, raw.length);
    if (t.length > field.max) throw new Error(`${field.label} is too long (${field.max} characters at most)`);
    if (field.type === 'text' || !t) return t;
    let u;
    try { u = new URL(t); } catch { throw new Error(`${field.label} must be a web address, like https://example.com`); }
    if (!/^https?:$/.test(u.protocol)) throw new Error(`${field.label} must be an http or https address`);
    if (u.username || u.password) throw new Error(`${field.label} must not contain a user name or password`);
    if (/\p{Cc}|\s/u.test(t)) throw new Error(`${field.label} must not contain blanks or line breaks`);
    return t;
  }

  // Rows, cleaned: { id, label, icon, color, ...one value for each declared field }. Throws an Error with a message for what is wrong.
  // `def` has `fixed` (ids), `maxLength` (label length, up to 30), `maxRows` (cleanMaxRows' answer; 20 when left out) and `fields` (cleanFields' answer). A list with no `fields` is
  // checked as it always was: a key a row has beyond the four is left out, not refused.
  function cleanRows(rows, def) {
    if (!Array.isArray(rows)) throw new Error('must be a list');
    const cap = rowCap(def);
    if (rows.length > cap) throw new Error(`can have at most ${cap} rows`);
    const labelMax = Math.min(30, def.maxLength || 30);
    const fields = Array.isArray(def.fields) ? def.fields : [];
    const out = [];
    const used = new Set((rows || []).map((r) => (r && typeof r.id === 'string' ? r.id : '')).filter(Boolean));
    rows.forEach((r, at) => {
      if (!r || typeof r !== 'object' || Array.isArray(r)) throw new Error(`has a row that is not a row (row ${at + 1})`);
      const label = oneLine(r.label, labelMax);
      if (!label) throw new Error(`every row needs a label (row ${at + 1} has none)`);
      if (typeof r.icon !== 'string' || !ICON_RE.test(r.icon)) throw new Error(`"${label}" needs an icon`);
      if (typeof r.color !== 'string' || !COLOR_RE.test(r.color)) throw new Error(`"${label}" needs a colour like #3b82f6`);
      let id = typeof r.id === 'string' ? r.id : '';
      if (id && !ID_RE.test(id)) throw new Error(`"${label}" has a bad id`);
      if (!id) {
        const base = slug(label) || 'item';
        id = base;
        for (let n = 2; used.has(id); n += 1) id = `${base.slice(0, 26)}-${n}`;
        used.add(id);
      }
      if (out.some((x) => x.id === id)) throw new Error(`"${label}" repeats an id`);
      const row = { id, label, icon: r.icon, color: r.color.toLowerCase() };
      if (fields.length) {
        for (const k of Object.keys(r)) {
          if (!ROW_KEYS.includes(k) && !fields.some((f) => f.key === k)) throw new Error(`"${label}" has a field "${oneLine(k, 30)}" this list does not have`);
        }
        for (const f of fields) {
          try { row[f.key] = cleanFieldValue(f, r[f.key]); } catch (err) { throw new Error(`"${label}": ${err.message}`); }
        }
      }
      out.push(row);
    });
    for (const f of def.fixed || []) if (!out.some((x) => x.id === f)) throw new Error(`the row "${f}" cannot be removed`);
    return out;
  }

  return { cleanRows, cleanFields, cleanFieldValue, cleanMaxRows, rowCap, MAX_ROWS, MAX_ROWS_LIMIT, MAX_FIELDS, FIELD_TYPES, FIELD_MAX_DEFAULT, FIELD_MAX_LIMIT, ROW_KEYS };
}));
