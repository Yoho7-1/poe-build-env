import test from 'node:test';
import assert from 'node:assert/strict';
import { itemKit, fillMods, fillCandidates, kitLevelOf, KIT_MAX_MODS } from '../scripts/design-kit.mjs';
import { decideLayer } from '../scripts/design-layers.mjs';
import { withAnoint } from '../scripts/analysis-candidates.mjs';
import { fillOrder, swapKit, swapLayeredKit, repairAttributes, missingResists } from '../scripts/design-gear.mjs';

const t = (type, side, group = type) => ({ type, side, groups: [group], tiers: [{ id: type + '1', text: type }] });
test('gear: affixes fill open sides only, one per group, at most five', () => {
  const types = [t('A', 'prefix'), t('B', 'prefix'), t('C', 'prefix'), t('D', 'prefix'), t('A2', 'prefix', 'A'), t('S', 'suffix'), t('S2', 'suffix')];
  const start = [{ type: 'A', side: 'prefix', id: 'A1' }];
  assert.deepEqual(fillMods(types, start, ['A2', 'B', 'C', 'D', 'S', 'S2', 'none']).map(m => m.type), ['A', 'B', 'C', 'S', 'S2']);
  assert.deepEqual(fillMods(types, start, []), start);
  assert.equal(start.length, 1);
});

test('gear: two-hand axe kit avoids the Vaal Axe implicit that PoB leaves unparsed', () => {
 const kit=itemKit({attr:'str',family:'Two Hand Axe',damageTypes:['Physical'],form:'hit'});
 const weapon=kit.replace_items.find(i=>i.slot==='Weapon 1');
 assert.match(weapon.text,/^Despot Axe/m);
 assert.doesNotMatch(weapon.text,/chance to Maim on Hit/);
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
  const withStr = itemKit({ ...args, first: [{ type: 'Strength', count: 2 }] });
  assert.equal(withStr.replace_items.filter(i => /to Strength/.test(i.text)).length, 2); // exactly the requested number of items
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
test('gear: a stated budget means the affordable kit level: lower tiers, no gem-level affix', () => {
  assert.equal(kitLevelOf({}), 'strong'); assert.equal(kitLevelOf({ budget: { amount: 300, currency: 'chaos' } }), 'affordable');
  assert.equal(kitLevelOf({ budget: { amount: 300 }, constraints: { kit: 'strong' } }), 'strong');
  const args = { attr: 'int', family: 'caster', damageTypes: ['Chaos'], form: 'damage_over_time', level: 'affordable' };
  assert.ok(!fillCandidates(args).some(c => /SkillGemLevel/.test(c.type)));
  const life = k => Number(/\+(\d+) to maximum Life/.exec(k.replace_items.find(i => i.slot === 'Helmet').text)[1]);
  const cheap = itemKit(args), strong = itemKit({ ...args, level: 'strong' });
  assert.ok(life(cheap) < life(strong)); assert.doesNotMatch(cheap.replace_items.map(i => i.text).join(), /Level of all/);
  assert.throws(() => itemKit({ ...args, level: 'rich' }), /Unknown kit level/);
});
test('layers: a life cost without recovery or an unpaid reservation is not taken whatever it gains', () => {
  const v = (dps, extra = {}) => ({ dps, ehp: 100, ms: 1, sustain: 5, life: null, payable: true, unmet: 0, ...extra });
  assert.equal(decideLayer(v(200), v(100)).taken, true);
  assert.match(decideLayer(v(200, { life: -10 }), v(100)).guard, /life cost/);
  assert.equal(decideLayer(v(200, { life: -10 }), v(100, { life: -10 })).taken, true); // an existing deficit is repaired last
  assert.equal(decideLayer(v(200, { payable: false }), v(100)).taken, false);
  assert.equal(decideLayer(v(90), v(100, { life: -5 })).taken, true); // losing damage to pay the cost
});
test('gear: late repairs reach armour without eldritch implicits and an anointed amulet', () => {
  const axes = [{ axis: 'spell', pattern: /spell damage/i, weight: 1 }], args = { attr: 'int', family: 'caster', damageTypes: ['Chaos'], form: 'damage_over_time', axes };
  const kit = itemKit(args), bare = itemKit({ ...args, axes: null }), at = (k, slot) => k.replace_items.find(i => i.slot === slot);
  const changes = { replace_items: kit.replace_items.map(i => i.slot === 'Boots' ? at(bare, 'Boots') : i.slot === 'Amulet' ? { ...i, text: withAnoint(i.text, 'Arcane Focus') } : i) };
  const next = swapLayeredKit(changes, args, { ...args, fill: ['LightningResistance'] });
  assert.ok(next.slots.includes('Boots') && next.slots.includes('Amulet'));
  assert.match(at(next.changes, 'Boots').text, /Lightning Resistance/); assert.doesNotMatch(at(next.changes, 'Boots').text, /exarch|eater/i);
  assert.match(at(next.changes, 'Amulet').text, /Allocates Arcane Focus/); assert.match(at(next.changes, 'Amulet').text, /Lightning Resistance/);
});
test('gear: a requirement left by a later layer is met by the rares, a failed repair changes nothing', () => {
  const args = { attr: 'int', family: 'caster', damageTypes: ['Fire'], form: 'hit', fill: ['IncreasedMana'] }, changes = { replace_items: itemKit(args).replace_items };
  const warn = ['You do not meet the Dexterity requirement of Lightning Coil'], run = ok => ({ output: { CombinedDPS: 1, TotalEHP: 1 }, engine_warnings: ok ? [] : warn });
  const go = enough => { const proto = { kitArgs: args }, row = {}; let left = 9; return { row, ...repairAttributes({ file: '-', final: run(false), finalChanges: changes, proto, row, budget: { left: () => left },
    ctx: { batch: (_f, l) => { left -= l.length; return new Map(l.map(c => [c, run(c.replace_items.filter(i => /to Dexterity/.test(i.text)).length >= enough)])); } } }) }; };
  const a = go(2); assert.equal(a.step.resolved, true); assert.equal(a.step.items, 2); assert.deepEqual(a.row.kit_first, [{ type: 'Dexterity', count: 2 }]);
  const b = go(99); assert.equal(b.step.resolved, false); assert.equal(b.finalChanges, changes);
});
