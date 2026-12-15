import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePrototype, specFromInspect } from '../scripts/mechanic-validate.mjs';
import { resolveMandatory, planScenarios, DEFAULT_MANDATORY_SCENARIOS } from '../scripts/design-robustness.mjs';
import { resourceModel, metrics } from '../scripts/analysis-core.mjs';
import { hardFilters } from '../scripts/design-blueprint.mjs';

const rule = spec => validatePrototype(spec, { only: ['sacrifice_life_cost'] }).checks[0];
const main = gems => ({ skills: [{ label: 'Main', gems }], main_gems: gems });

test('E2: Sacrifice life cost is judged by settled life, never passed without numbers', () => {
  assert.equal(rule({ skills: [{ gems: ['Fireball'] }], main_gems: ['Fireball'] }).status, 'not_applicable');
  assert.equal(rule(main(['Fireball', 'Sacrifice'])).status, 'unknown');
  // Continuous PoB 4 uses/s against 100 regen: life settles near 2.5%, rounded to 3%.
  const drained = rule({ ...main(['Fireball', 'Sacrifice']), main_use_rate: 4, life_unreserved: 5000, life_regen_per_s: 100 });
  assert.equal(drained.status, 'fail'); assert.match(drained.evidence, /settles near 3%/);
  assert.equal(rule({ ...main(['Fireball', 'Sacrifice']), main_use_rate: 1, life_unreserved: 1000, life_regen_per_s: 150 }).status, 'unknown');
  assert.equal(rule({ ...main(['Fireball', 'Sacrifice']), main_use_rate: 0.1, life_unreserved: 5000, life_regen_per_s: 150 }).status, 'pass');
  assert.equal(rule({ skills: [{ gems: ['Arc', 'Sacrifice'] }], main_gems: ['Fireball'] }).status, 'unknown');
});

test('E2: run-derived spec carries main group, use rate and life recovery', () => {
  const inspect = { main_socket_group: 2, skills: [{ label: 'Aura', gems: [{ name: 'Anger' }] }, { label: 'Main', gems: [{ name: 'Fireball' }, { name: 'Sacrifice' }] }] };
  const spec = specFromInspect(inspect, { output: { Speed: 2, LifeUnreserved: 4000, LifeRegenRecovery: 80 } });
  assert.deepEqual(spec.main_gems, ['Fireball', 'Sacrifice']);
  assert.equal(spec.main_use_rate, 2); assert.equal(spec.life_unreserved, 4000); assert.equal(spec.life_regen_per_s, 80);
});

test('E2: mandatory scenarios use guaranteed flasks; an equivalent twin falls back to the clean scenario', () => {
  assert.deepEqual(DEFAULT_MANDATORY_SCENARIOS, ['boss:map_boss:partial_flasks', 'rare:partial_flasks']);
  assert.deepEqual(resolveMandatory(DEFAULT_MANDATORY_SCENARIOS, [{ id: 'rare:partial_flasks', reason: 'all_active_flasks_established_uptime' }, { id: 'boss:map_boss:partial_flasks', reason: 'calculation_limit' }]),
    ['boss:map_boss:partial_flasks', 'rare']);
  assert.deepEqual(resolveMandatory(DEFAULT_MANDATORY_SCENARIOS, [{ id: 'boss:map_boss:partial_flasks', reason: 'flask_uptime_unavailable' }]), DEFAULT_MANDATORY_SCENARIOS);
  assert.equal(resolveMandatory('all', []), 'all');
  const ids = planScenarios({ request: { map_tier: 16 }, mapMods: [] }).scenarios.map(s => s.id);
  assert.ok(ids.indexOf('rare:partial_flasks') < ids.indexOf('boss:map_boss:unbuffed'), 'mandatory twins are planned before stress scenarios');
});

test('E2: resource model counts regen, leech and on-hit, uses an assumed use rate and keeps the continuous value', () => {
  // Totem: PoB prices placement spam 112 x 4.75/s = 532/s; assumed 2 placements/s -> 224/s.
  const totem = { ManaPerSecondCost: 532, ManaCost: 112, TotemPlacementSpeed: 4.75, ManaRegenRecovery: 132.8, ManaOnHitRate: 20, ManaLeechGainRate: 30, MaxManaLeechRate: 237.6, ManaRecoup: 5 };
  const m = resourceModel(totem, { useRate: 2 });
  assert.equal(m.use_rate.pob, 4.75); assert.ok(Math.abs(m.mana.cost_per_s - 224) < 1e-9);
  assert.ok(Math.abs(m.mana.net - (132.8 + 30 - 224)) < 1e-9); assert.ok(Math.abs(m.mana.net_continuous - (162.8 - 532)) < 1e-9);
  assert.deepEqual(m.mana.uncounted, ['recoup']); assert.equal(m.basis, 'single_target');
  assert.ok(Math.abs(metrics.mana_sustain.read(totem) - m.mana.net) < 1e-9); // totems: the replacement rate is the default
  assert.equal(resourceModel(totem).use_rate.source, 'totem_replacement_rate');
  // A slow skill below the assumed rate keeps the PoB cost.
  assert.equal(resourceModel({ ManaPerSecondCost: 50, Speed: 1, ManaRegen: 10 }).mana.cost_per_s, 50);
  assert.equal(resourceModel(totem, { useRate: 'continuous' }).mana.cost_per_s, 532);
  // Life costs: unsustained life cost is a hard failure, no life cost is null (not applicable).
  assert.equal(metrics.life_cost_sustain.read({ LifePerSecondCost: 300, Speed: 2, LifeRegenRecovery: 100 }), -200);
  assert.equal(metrics.life_cost_sustain.read({ LifePerSecondCost: 0, Speed: 2, LifeRegenRecovery: 100 }), null);
  assert.ok(hardFilters({ life_cost_sustain: -200 }, {}).some(f => f.code === 'life_cost_not_sustained'));
});

test('resource recovery uses the PoB combined gain once for all pools', () => {
  const m = resourceModel({ManaPerSecondCost: 40, ManaRegen: 10, ManaLeechGainRate: 25, ManaOnHitRate: 20,
    LifePerSecondCost: 40, LifeRegenRecovery: 10, LifeLeechGainRate: 25, LifeOnHitRate: 20,
    ESPerSecondCost: 40, EnergyShieldRegenRecovery: 10, EnergyShieldLeechGainRate: 25, EnergyShieldOnHitRate: 20});
  for (const pool of [m.mana,m.life,m.es]) {
    assert.equal(pool.net,-5); // Old double counting incorrectly passed with +15.
    assert.deepEqual(pool.recovery,{regen:10,leech:5,on_hit:20});
  }
  assert.equal(resourceModel({ManaPerSecondCost:10,ManaOnHitRate:20}).mana.net,10);
});

test('resource payment and fluid depletion are distinct from continuous sustain', () => {
  const eb = { ManaCost:117,ManaUnreserved:13,ManaCostPayablePool:356,ManaPerSecondCost:0,ManaRegen:31 };
  assert.equal(resourceModel(eb).mana.payment.affordable,true);
  assert.ok(!hardFilters({dps:1,mana_cost:117,mana_unreserved:13,mana_payable_pool:356,mana_sustain:31},{}).some(f=>f.code==='cannot_pay_cost'));
  assert.ok(hardFilters({dps:1,mana_cost:38,mana_unreserved:-458,mana_payable_pool:1621,mana_sustain:30.5},{}).some(f=>f.code==='reservation_exceeds_mana'));
  const m = resourceModel({ManaCost:45,ManaUnreserved:32,ManaPerSecondCost:90,ManaRegen:100});
  assert.equal(m.mana.net,10);
  assert.equal(m.mana.payment.affordable,false);
  assert.equal(m.mana.depletion_seconds_approx,null);
  const draining=resourceModel({ManaCost:8,ManaUnreserved:288,ManaPerSecondCost:150,ManaRegen:10});
  assert.equal(draining.mana.payment.affordable,true);
  assert.equal(draining.mana.depletion_seconds_approx,288/140);
  assert.equal(resourceModel({ManaPerSecondCost:10}).mana.payment.affordable,null);
  assert.equal(draining.use_rate.source,'pob_continuous');
});

test('seed config: keys unknown to the pinned PoB are ignored, not written', async () => {
  const { neutralConfig } = await import('../scripts/design-seed.mjs');
  const { pobConfigVars } = await import('../scripts/pob.mjs');
  const nc = neutralConfig({ useInspirationCharges: true, usePowerCharges: true }, {}, [], pobConfigVars());
  assert.deepEqual(nc.ignored, ['useInspirationCharges']); assert.equal(nc.config.usePowerCharges, false);
});

test('scoreboard: a task without a prototype still meters its stage calculations', async () => {
  const { scoreTask, SCOREBOARD_TASKS } = await import('../scripts/scoreboard.mjs');
  const r = scoreTask(SCOREBOARD_TASKS[0], { status: 'unconfirmed', calculations: { stages: [{ name: 'generation', used: 150 }], total_used: null } }, '.', { gems: new Map() });
  assert.equal(r.status, 'no_prototype'); assert.equal(r.calculations.used, 150);
});

