/*
 * check-maps-road-names.mjs -- the street names on the map: the medium and major roads' names, along the line, from zoom 15 on,
 * in the place-name colour, with the English name preferred. The real style code is run without a browser.
 *
 * Usage: node modules/maps/test/check-maps-road-names.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../src/maps-lib-d-style.js', import.meta.url), 'utf8');
try {
  const lib = new Function(`${src}\nreturn { buildStyle, rgbOf, ratioOf };`)();
  const themes = {
    dark: { bg: [26, 20, 16], section: [36, 28, 22], text: [241, 230, 216], dim: [168, 153, 138], blue: [106, 166, 232], green: [111, 191, 115] },
    light: { bg: [238, 237, 232], section: [247, 246, 242], text: [24, 23, 20], dim: [85, 83, 75], blue: [42, 98, 176], green: [46, 125, 50] },
  };
  for (const [mode, t] of Object.entries(themes)) {
    const style = lib.buildStyle(t, { tiles: 'pmtiles://https://x/y.pmtiles', glyphs: 'https://x/{fontstack}/{range}.pbf' });
    const ids = style.layers.map((l) => l.id);
    const label = style.layers.find((l) => l.id === 'roads-label');
    assert.ok(label, `${mode}: there is a street-name layer`);
    assert.equal(label.type, 'symbol');
    assert.equal(label['source-layer'], 'roads');
    assert.equal(label.minzoom, 15, `${mode}: names show from zoom 15`);
    assert.equal(label.layout['symbol-placement'], 'line', `${mode}: a name runs along its street`);
    assert.deepEqual(label.layout['text-field'], ['coalesce', ['get', 'name:en'], ['get', 'name']], `${mode}: the English name where there is one`);
    const f = JSON.stringify(label.filter);
    for (const kind of ['medium_road', 'major_road', 'highway']) assert.ok(f.includes(kind), `${mode}: ${kind} is named`);
    for (const kind of ['minor_road', 'path', 'other']) assert.ok(!f.includes(kind), `${mode}: ${kind} is not named`);
    assert.ok(f.includes('is_tunnel'), `${mode}: a tunnel is not named`);
    assert.ok(f.includes('"has","name"'), `${mode}: a road with no name has no label`);
    assert.ok(ids.indexOf('roads-label') > ids.indexOf('roads-major'), `${mode}: names are drawn over every road`);
    assert.ok(label.layout['text-font'].every((x) => /^Noto Sans /.test(x)), `${mode}: a font the module ships`);
    const land = lib.rgbOf(style.layers.find((l) => l.id === 'earth').paint['fill-color']);
    assert.ok(lib.ratioOf(lib.rgbOf(label.paint['text-color']), land) >= 4.5, `${mode}: a street name reads on the land (4.5:1)`);
    assert.equal(label.paint['text-halo-color'], style.layers.find((l) => l.id === 'earth').paint['fill-color'], `${mode}: the halo is the land`);
  }
  // Several map files: each one's names are drawn from its own source.
  const two = lib.buildStyle({}, { tiles: ['a', 'b'], glyphs: 'g' });
  assert.deepEqual(two.layers.filter((l) => l.id.startsWith('roads-label')).map((l) => l.source), ['map', 'map1']);
} catch (err) {
  console.error(`check-maps-road-names: ${err.message}`);
  process.exit(1);
}
console.log('check-maps-road-names: OK');
