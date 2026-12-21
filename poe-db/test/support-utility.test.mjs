import test from 'node:test';import assert from 'node:assert/strict';
import {supportUtility} from '../scripts/support-utility.mjs';
test('utility is measured only from favourable PoB deltas and never claims strength',()=>{
 const r=supportUtility({withOutput:{ManaCost:27,'MainHand:EnemyStunDuration':0.87,'MainHand:EnemyStunThresholdMod':0.56,EnduranceCharges:0},withoutOutput:{ManaCost:22,'MainHand:EnemyStunDuration':0.75,'MainHand:EnemyStunThresholdMod':0.75,EnduranceCharges:0}});
 assert.equal(r.status,'utility_measured');assert.deepEqual(r.favourable.sort(),['MainHand:EnemyStunDuration','MainHand:EnemyStunThresholdMod']);assert.deepEqual(r.unfavourable,['ManaCost']);
 assert.deepEqual(r.claims,{strong:'unknown',required:'unknown'});
 assert.ok(r.not_modelled.some(n=>n.metric==='charge_generation_rate'));assert.ok(r.not_modelled.some(n=>n.metric==='duration_area'));
 assert.ok(!r.metrics.some(m=>m.metric==='EnduranceCharges'),'zero delta is not a metric');
});
test('cost-only or empty deltas stay utility_unknown with a reason',()=>{
 assert.equal(supportUtility({withOutput:{ManaCost:2,Speed:4},withoutOutput:{ManaCost:1,Speed:4}}).reason,'only_unfavourable_pob_deltas');
 assert.equal(supportUtility({withOutput:{Speed:4},withoutOutput:{Speed:4}}).reason,'no_pob_utility_delta');
 assert.equal(supportUtility({withOutput:null,withoutOutput:{}}).reason,'missing_pob_output');
 const changed=supportUtility({withOutput:{Speed:5},withoutOutput:{Speed:4},sameSelection:false});assert.equal(changed.status,'utility_unknown');assert.equal(changed.reason,'selection_or_damage_basis_changed');
 const half=supportUtility({withOutput:{TrapThrowingSpeed:2},withoutOutput:{}});assert.equal(half.metrics[0].effect,'unknown');assert.equal(half.status,'utility_unknown');
});
