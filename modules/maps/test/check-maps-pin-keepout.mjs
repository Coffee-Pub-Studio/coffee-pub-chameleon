/*
 * check-maps-pin-keepout.mjs -- the map's own names step aside from the pins (a saved place at the heart of "Little Italy" put its
 * pin on top of the name). Each pin has an invisible box on the map, drawn above the names and placed first. The style library's
 * pieces are run; the page is read to see they are wired to every place the pins are drawn.
 *
 * Usage: node modules/maps/test/check-maps-pin-keepout.mjs. Exits 1 on any failure.
 */
import fs from 'node:fs';
import assert from 'node:assert/strict';

const read = (f) => fs.readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
try {
  const lib = new Function(`${read('maps-lib-d-style.js')}\nreturn { KEEPOUT, keepoutImage, keepoutFeatures, keepoutLayer, buildStyle };`)();
  // The picture is transparent: nothing is ever drawn from it.
  const img = lib.keepoutImage();
  assert.equal(img.data.length, img.width * img.height * 4, 'a whole picture');
  assert.ok(img.data.every((x) => x === 0), 'the picture is fully transparent');
  // The features: a pin stands on its tip (bottom), anything else is centred (a cluster); a bad point is left out.
  const f = lib.keepoutFeatures([{ lng: 1, lat: 2, anchor: 'bottom' }, { lng: 3, lat: 4, anchor: 'center' }, { lng: NaN, lat: 1, anchor: 'bottom' }, null]);
  assert.equal(f.features.length, 2);
  assert.deepEqual(f.features[0].geometry.coordinates, [1, 2]);
  assert.equal(f.features[0].properties.anchor, 'bottom');
  assert.equal(f.features[1].properties.anchor, 'center');
  assert.equal(lib.keepoutFeatures().features.length, 0, 'no pins, no boxes');
  // The layer: always placed, never drawn from a sprite, over every name (it is added last by the page, after the style's layers).
  const layer = lib.keepoutLayer();
  assert.equal(layer.type, 'symbol');
  assert.equal(layer.layout['icon-allow-overlap'], true, 'a box is always placed');
  assert.equal(layer.layout['icon-ignore-placement'], false, 'and it blocks the names that would touch it');
  assert.equal(layer.layout['icon-image'], lib.KEEPOUT.id);
  assert.ok(!('text-field' in layer.layout), 'no text');
  // The style itself draws none of it: a picture map and the world map have no pin boxes of their own.
  const style = lib.buildStyle({}, { tiles: 't', glyphs: 'g' });
  assert.ok(!style.layers.some((l) => l.id === lib.KEEPOUT.id));
  // The page: boxes follow every pin that is drawn, the new-place pin, and a replaced style (the theme).
  const page = read('maps.js');
  assert.match(page, /m\.keepAnchor = anchor;/, 'every marker remembers how it stands');
  assert.match(page, /draftMarker\.keepAnchor = 'bottom';/, 'the new-place pin too');
  assert.match(page, /\n    hydrate\(root\);\n    syncKeepout\(\);\n    if \(keep\) \{/, 'drawPins draws the boxes');
  assert.match(page, /draftMarker\.keepAnchor = 'bottom';\n    hydrate\(root\);\n    syncKeepout\(\);/, 'drawDraft draws the boxes');
  assert.match(page, /map\.on\('styledata', syncKeepout\);/, 'a new style gets its boxes again');
  assert.match(page, /if \(!map\.getLayer\('places-city'\)\) return;/, 'a picture map, which draws no names, gets none');
} catch (err) {
  console.error(`check-maps-pin-keepout: ${err.message}`);
  process.exit(1);
}
console.log('check-maps-pin-keepout: OK');
