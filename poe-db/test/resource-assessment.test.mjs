import test from 'node:test';
import assert from 'node:assert/strict';
import { resourceModel, resourceAssessment, resourceRateBoundary } from '../scripts/analysis-core.mjs';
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
