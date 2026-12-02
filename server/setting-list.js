// A `list` setting: rows that each have a label, an icon and a colour (a plan's marker types, say), and, when the setting declares
// `fields`, an extra text, web address or tick for each. Some rows may be fixed by the module (they must always be there and cannot be
// removed; their label, icon and colour can change). A new row arrives with no id and gets one made from its label. Shared by the
// manifest check (the default) and the value check (what an admin saves). The rule itself is public/list-rule.js, the one copy the
// pages also run, so a list pasted into the settings form is refused for what a save would refuse.
'use strict';

const { cleanRows, cleanFields, cleanMaxRows, rowCap, MAX_ROWS, MAX_ROWS_LIMIT, MAX_FIELDS } = require('../public/list-rule');

module.exports = { cleanRows, cleanFields, cleanMaxRows, rowCap, MAX_ROWS, MAX_ROWS_LIMIT, MAX_FIELDS };
