// Kit Flask 1 (life flask) carries the Bleeding / Corrupted Blood immunity suffix; utility flasks do not.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { flaskPlan, flaskText, LIFE_FLASK_SUFFIX_LINES } from '../scripts/design-kit.mjs';
import { catalog, buildItem } from '../scripts/item-builder.mjs';

const cacheReady = fs.existsSync(fileURLToPath(new URL('../cache/knowledge/mods.json', import.meta.url)));

test('kit Flask 1 text contains the immunity suffix lines, utility flasks do not', () => {
  const [slot, base, auto] = flaskPlan({ attr: 'dex', family: 'Bow', form: 'attack_hit' })[0];
  assert.deepEqual([slot, base, auto], ['Flask 1', 'Divine Life Flask', false]);
  const text = flaskText(base, auto);
  for (const line of LIFE_FLASK_SUFFIX_LINES) assert.ok(text.split('\n').includes(line));
  assert.match(text, /Implicits: 0\nGrants Immunity to Bleeding/);
  assert.doesNotMatch(flaskText('Quicksilver Flask', true), /Immunity/);
});

test('suffix is the legal top tier on Divine Life Flask ilvl 84 (item builder)', { skip: !cacheReady }, () => {
  const r = buildItem({ base: 'Divine Life Flask', ilvl: 84, rarity: 'magic', mods: ['FlaskBleedCorruptingBloodImmunity4_'], roll: 'max', quality: 20 });
  const lines = String(r.text ?? r.item_text ?? JSON.stringify(r));
  for (const line of LIFE_FLASK_SUFFIX_LINES) assert.ok(lines.includes(line), line);
});
