import test from 'node:test';
import assert from 'node:assert/strict';
import { resourceModel, resourceAssessment } from '../scripts/analysis-core.mjs';
test('continuous deficit and affordability do not establish gameplay upkeep',()=>{
 const m=resourceModel({ManaPerSecondCost:100,ManaCost:10,ManaUnreserved:50,ManaRegenRecovery:5});
 const a=resourceAssessment(m); assert.equal(a.continuous.mana.affordable,true); assert.equal(a.continuous.mana.net,-95);
 assert.equal(a.gameplay_sustain,'unknown'); assert.equal(a.upkeep.status,'unknown');
 assert.equal(resourceAssessment(m,{upkeep:{paid_events_per_second:1,verified:true}}).upkeep.status,'unknown');
 assert.equal(resourceAssessment(m,{upkeep:{paid_events_per_second:1,verified:true,evidence:'measured refresh interval'}}).upkeep.status,'evidenced_rate_requires_recalculation');
});
