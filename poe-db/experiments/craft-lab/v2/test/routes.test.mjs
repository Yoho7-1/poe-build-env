import test from 'node:test';
import assert from 'node:assert/strict';
import { loadCatalog } from '../catalog.mjs';
import { craftRoutes, benchFinish } from '../routes.mjs';
import { train } from '../training.mjs';
import { rules } from '../rules.mjs';
import { validateCondition } from '../session.mjs';
import { normalizeAction } from '../actions.mjs';

const catalog = loadCatalog();
const target = { all: [{ min_tier: [{ type: 'IncreasedLife', tier: 3 }] }, { min_tier: [{ type: 'FireResistance', tier: 3 }] }] };
const scenario = (item = {}) => ({ item: { base: 'Hubris Circlet', item_level: 84, rarity: 'normal', ...item }, seed: 1, budget: null, unlocked_recipes: 'all_assumed', start_cost: null, target });
const simulate = (sc, r, opts = { episodes: 3, seed: 3, max_steps: 15 }) => { const { seed: _s, ...start } = sc; return train(catalog, { start: { ...start, target: r.target ?? start.target }, policy: r.policy }, opts); };

test('routes cover harvest reforge, augment, fossil pairs; every rule id is registered; policies validate', () => {
  const out = craftRoutes(catalog, scenario());
  const fam = new Set(out.routes.map(r => r.family));
  for (const f of ['harvest_reforge', 'harvest_augment', 'fossil_pair']) assert.ok(fam.has(f), f);
  for (const r of out.routes) {
    for (const id of r.rule_ids) assert.ok(rules[id], `missing rule ${id}`);
    assert.ok(r.rule_ids.includes('route.policy_heuristic')); assert.ok(r.confidence.model >= 1);
    for (const p of r.policy) { if (p.when) validateCondition(catalog, p.when); normalizeAction(p.action); }
  }
  const pair = out.routes.find(r => r.family === 'fossil_pair');
  assert.equal(pair.fossils.length, 2); assert.ok(pair.rank_score > pair.rank_score_unfossiled);
  // A fossil that zeroes a target tag is excluded with its reason; mechanics absent in 3.30 are omitted, not invented.
  const blocked = out.omitted.find(o => o.reason === 'fossil_blocks_a_target_type');
  assert.ok(blocked.fossils.some(f => f.fossil === 'Frigid Fossil' && f.blocks.includes('FireResistance')));
  assert.ok(!out.routes.some(r => r.fossils?.includes('Frigid Fossil')));
  for (const f of ['harvest_remove_add', 'multimod', 'harvest_swap']) assert.ok(out.omitted.some(o => o.family === f), f);
  assert.equal(out.omitted.find(o => o.family === 'harvest_swap').reason, 'swap_cost_unpublished_3_30_requires_assume');
});

test('swap needs an explicit valid cost assumption; augment is omitted on influenced items', () => {
  const bad = craftRoutes(catalog, scenario(), { assume: { harvest_swap_cost: { 'Wild Crystallised Lifeforce': 150, 'Vivid Crystallised Lifeforce': 150 } } });
  assert.equal(bad.omitted.find(o => o.family === 'harvest_swap').reason, 'invalid_assumed_swap_cost');
  const ok = craftRoutes(catalog, scenario(), { assume: { harvest_swap_cost: { 'Wild Crystallised Lifeforce': 300, 'Vivid Crystallised Lifeforce': 300 } } });
  const swap = ok.routes.find(r => r.family === 'harvest_swap');
  assert.ok(swap.rule_ids.includes('route.swap_cost_assumed')); assert.equal(swap.assumptions[0].id, 'harvest_swap_cost');
  const inf = craftRoutes(catalog, scenario({ influences: ['Shaper'] }));
  assert.equal(inf.omitted.find(o => o.family === 'harvest_augment').reason, 'refused_on_influenced_item');
});

test('bench finish with multimod: target gains the crafted mods, slots are simulated, limits are refused', () => {
  const sc = scenario({ rarity: 'rare', mods: ['IncreasedLife9', 'FireResist6'] });
  const out = craftRoutes(catalog, sc, { bench: ['EinharMasterIncreasedMana1', 'EinharMasterColdResist2'] });
  const r = out.routes.find(x => x.family === 'bench_finish');
  assert.ok(r.id.endsWith('+bench_multimod')); assert.ok(r.bench[0].multimod && r.bench[0].side === 'suffix');
  assert.ok(r.rule_ids.includes('meta.multimod') && r.rule_ids.includes('bench.metamod_slot'));
  assert.deepEqual(r.target.all.at(-1), { mods: ['EinharMasterIncreasedMana1', 'EinharMasterColdResist2'] });
  const t = simulate(sc, r, { episodes: 2, seed: 3, max_steps: 6 });
  assert.equal(t.outcomes.success, 2); assert.ok(t.total_spent['Divine Orb'] > 0);
  assert.equal(benchFinish(catalog, sc, ['EinharMasterIncreasedMana1', 'EinharMasterColdResist2', 'EinharMasterLightningResist2']).reason, 'more_than_two_crafts_exceed_multimod_limit');
  assert.equal(benchFinish(catalog, sc, ['EinharMasterFireResist2']).status, 'ok');
  assert.equal(benchFinish(catalog, sc, ['EinharMasterColdResist2', 'EinharMasterColdResist3__']).reason, 'bench_crafts_share_a_family');
  const one = craftRoutes(catalog, sc, { bench: ['EinharMasterIncreasedMana1'] });
  assert.ok(one.routes.find(x => x.family === 'bench_finish').id.endsWith('+bench'));
  assert.equal(one.omitted.find(o => o.family === 'multimod').reason, 'needs_two_bench_crafts');
});

test('generated routes run in craftsim without rejections (light run)', () => {
  const sc = scenario();
  for (const r of craftRoutes(catalog, sc, { harvest_tags: 1, augments: 1, fossil_pairs: 1 }).routes) {
    const t = simulate(sc, r);
    assert.equal(t.outcomes.action_rejected, 0, r.id);
  }
});
