import test from 'node:test';
import assert from 'node:assert/strict';
import { resourceModel, resourceAssessment, resourceRateBoundary } from '../scripts/analysis-core.mjs';
import {hardFilters} from '../scripts/design-blueprint.mjs';

test('EB event payment uses continuous ES cost when the pinned ESCost field is zero',()=>{
 const model=resourceModel({Speed:4,ESCost:0,ESPerSecondCost:80,EnergyShield:15,EnergyShieldRegenRecovery:0});
 assert.equal(model.es.payment.event_cost,20);assert.equal(model.es.payment.affordable,false);
 assert.equal(model.es.net,-80);
 const failures=hardFilters({dps:1,mana_sustain:10,es_cost_sustain:-80},{});
 assert.ok(failures.some(f=>f.code==='es_cost_not_sustained'));
 assert.equal(hardFilters({dps:1,mana_sustain:10,es_cost_sustain:1},{}).length,0);
});
test('continuous deficit and affordability do not establish gameplay upkeep',()=>{
 const m=resourceModel({ManaPerSecondCost:100,ManaCost:10,ManaUnreserved:50,ManaRegenRecovery:5});
 const a=resourceAssessment(m); assert.equal(a.continuous.mana.affordable,true); assert.equal(a.continuous.mana.net,-95);
 assert.equal(a.gameplay_sustain,'unknown'); assert.equal(a.upkeep.status,'unknown');
 assert.equal(resourceAssessment(m,{upkeep:{paid_events_per_second:1,verified:true}}).upkeep.status,'unknown');
 assert.equal(resourceAssessment(m,{upkeep:{paid_events_per_second:1,verified:true,evidence:'measured refresh interval'}}).upkeep.status,'evidenced_rate_requires_recalculation');
});
test('paid-event bound excludes hit recovery and does not turn into gameplay evidence',()=>{
 const m=resourceModel({Speed:4,Repeats:2,ManaPerSecondCost:40,ManaCost:20,ManaUnreserved:50,ManaRegenRecovery:10,ManaLeechGainRate:100,LifePerSecondCost:0,ESPerSecondCost:0});
 const b=resourceRateBoundary(m);
 assert.equal(b.resources.mana.cost_per_paid_event,20);
 assert.equal(b.paid_events_per_second,0.5);
 assert.equal(b.gameplay_sustain,'unknown');
 assert.equal(resourceAssessment(m).continuous.mana.net,70);
 const missing=resourceRateBoundary(resourceModel({Speed:2,ManaPerSecondCost:40,LifePerSecondCost:0,ESPerSecondCost:0}));
 assert.equal(missing.resources.mana.status,'unknown');assert.equal(missing.paid_events_per_second,null);
 const unknownLife=resourceRateBoundary(resourceModel({Speed:2,ManaPerSecondCost:40,ManaRegenRecovery:10,ESPerSecondCost:0}));
 assert.equal(unknownLife.status,'partial');assert.equal(unknownLife.paid_events_per_second,null);
});

test('build degeneration is paid from regeneration before skill costs (Blood Rage with Mind Over Matter)', async () => {
  const { resourceModel } = await import('../scripts/analysis-core.mjs');
  const o = { ManaPerSecondCost: 81.4, ManaRegenRecovery: 16.3, NetManaRegen: -89.3, ManaLeechGainRate: 132.8, ManaCost: 63, ManaUnreserved: 166, TotalBuildDegen: 264 };
  assert.equal(Math.round(resourceModel(o).mana.net * 10) / 10, -37.9);
  assert.equal(Math.round(resourceModel({ ...o, TotalBuildDegen: 0 }).mana.net * 10) / 10, 67.7);
});
