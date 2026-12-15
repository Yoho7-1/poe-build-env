import test from 'node:test';
import assert from 'node:assert/strict';
import { itemKit, fillMods, fillCandidates, KIT_MAX_MODS } from '../scripts/design-kit.mjs';
import { fillOrder, swapKit, missingResists } from '../scripts/design-gear.mjs';

const t = (type, side, group = type) => ({ type, side, groups: [group], tiers: [{ id: type + '1', text: type }] });
test('gear: affixes fill open sides only, one per group, at most five', () => {
  const types = [t('A', 'prefix'), t('B', 'prefix'), t('C', 'prefix'), t('D', 'prefix'), t('A2', 'prefix', 'A'), t('S', 'suffix'), t('S2', 'suffix')];
  const start = [{ type: 'A', side: 'prefix', id: 'A1' }];
  assert.deepEqual(fillMods(types, start, ['A2', 'B', 'C', 'D', 'S', 'S2', 'none']).map(m => m.type), ['A', 'B', 'C', 'S', 'S2']);
  assert.deepEqual(fillMods(types, start, []), start);
  assert.equal(start.length, 1);
});
test('gear: the filled kit is legal, keeps the planned affixes and respects the limit', () => {
  const args = { attr: 'int', family: 'caster', damageTypes: ['Chaos'], form: 'damage_over_time' };
  const names = fillCandidates(args).map(c => c.type);
  assert.ok(names.includes('GlobalDamageOverTimeMultiplier') && names.includes('EnergyShield'));
  const plain = itemKit(args), full = itemKit({ ...args, fill: ['GlobalDamageOverTimeMultiplier', 'EnergyShield', 'LocalEnergyShieldPercent'] });
  const text = (k, slot) => k.replace_items.find(i => i.slot === slot).text;
  assert.match(text(full, 'Amulet'), /Damage over Time Multiplier/); assert.match(text(full, 'Amulet'), /maximum Life/);
  assert.doesNotMatch(text(plain, 'Amulet'), /Damage over Time Multiplier/);
  assert.equal(KIT_MAX_MODS, 5);
  const changes = { replace_items: plain.replace_items.map(i => i.slot === 'Ring 1' ? { ...i, text: 'a unique' } : i) };
  const swapped = swapKit(changes, plain, full);
  assert.ok(swapped.slots.includes('Amulet') && !swapped.slots.includes('Ring 1'));
  assert.equal(text(swapped.changes, 'Ring 1'), 'a unique');
});
test('gear: inert affixes are not probed, scaling ones go first; unknown resistance is not a deficit', () => {
  const axes = [{ axis: 'dot', pattern: /damage over time/i, weight: 1 }];
  const order = fillOrder([{ type: 'ItemFoundRarityIncrease', text: 'x' }, { type: 'EnergyShield', text: '+40 to maximum Energy Shield' }, { type: 'Dexterity', text: '+40 to Dexterity' }], axes, 'caster').map(c => c.type);
  assert.deepEqual(order, ['EnergyShield', 'Dexterity']);
  assert.deepEqual(missingResists({ FireResist: 75, FireResistMax: 75, ColdResist: 60, ColdResistMax: 75 }), ['Cold']);
  assert.deepEqual(missingResists({ FireResist: 76, ColdResist: 75, LightningResist: 63 }), ['Lightning']); // no maximum in the output: 75
  assert.deepEqual(missingResists(null), []);
});
