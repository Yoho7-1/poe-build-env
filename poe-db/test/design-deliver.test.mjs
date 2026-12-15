import test from 'node:test';
import assert from 'node:assert/strict';
import { pickUniqueLine, variantTokens, itemTitle } from '../scripts/delivery-pricing.mjs';
import { guideRu, deliveryRequest } from '../scripts/design-deliver.mjs';
import { workflowSeed } from '../scripts/design-generate.mjs';

test('unique price: the variant named by the item text, else the cheapest line as a floor', () => {
  const lines = [{ chaos: 680000, variant: { variant: '5 Flasks' } }, { chaos: 73000, variant: { variant: '4 Flasks' } }, { chaos: 14600, variant: { variant: '2 Flasks' } }];
  const text = 'Rarity: UNIQUE\nMageblood\nHeavy Belt\nImplicits: 2\n+34 to Dexterity\nLeftmost 4 Magic Utility Flasks constantly apply their Flask Effects to you';
  assert.deepEqual(pickUniqueLine(lines, text), { chaos: 73000, class: 'unique_variant_match', variant: '4 Flasks' });
  assert.equal(pickUniqueLine(lines, 'Rarity: UNIQUE\nMageblood').class, 'unique_floor');
  assert.equal(pickUniqueLine(lines, 'Rarity: UNIQUE\nMageblood').chaos, 14600);
  assert.equal(pickUniqueLine([], 'x'), null);
  assert.deepEqual(variantTokens('4 Flasks'), ['4', 'Flasks']);
  assert.equal(itemTitle('Rarity: UNIQUE\nMageblood\nHeavy Belt'), 'Mageblood');
});

test('delivery guide states the lower bound, unknown parts and illegal items', () => {
  const r = { source: { xml: 'x.xml' }, files: { code: 'out/pob-code.txt' }, main_skill: { slot: 'Body Armour', gems: ['Fireball 20/20'] },
    steps: { encounters: { map_tier: 16, boss_dps: 2e6, rare_dps: 3e6, weakest_max_hit: 9000, weakest_type: 'Physical', ehp: 6e4, life: 5000, energy_shield: 0, resists: { fire: 75, cold: 75, lightning: 75, chaos: 0 }, mana_sustain: 3 },
      price: { low_chaos: 5000, low_divine: 20, confirmed_chaos: 3000, divine_chaos: 250, priced: [{ name: 'Tattoo A', chaos: 10, cost_class: 'market_snapshot_confirmed' }, { name: 'Tattoo A', chaos: 10, cost_class: 'market_snapshot_confirmed' }], unknown: [{ id: 'item:Helmet', name: 'Doom Visor' }] },
      legality: { items: [{ slot: 'Ring 1', status: 'fail', reasons: ['mod_above_item_level'] }] }, coverage: { findings: [] } } };
  const md = guideRu(r, null, { ascendancy: 'Elementalist', level: 95 });
  assert.match(md, /Не меньше 5000 chaos/);
  assert.match(md, /Позиций без цены: 1 — это не ноль/);
  assert.match(md, /Tattoo A ×2/);
  assert.match(md, /Ring 1: fail/);
});

test('delivery budget works without a request file; no option means no request', () => {
  const r = deliveryRequest({ budget: '20div' });
  assert.equal(r.budget.amount, 20);
  assert.match(r.budget.currency, /^div/);
  assert.equal(deliveryRequest({}), null);
});

test('workflow from the command line uses no corpus seed unless it is named', () => {
  assert.equal(workflowSeed({}), 'none');
  assert.equal(workflowSeed({ 'generation-seed': 'both' }), 'both');
});
