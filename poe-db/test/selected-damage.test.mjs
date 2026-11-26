import test from 'node:test';
import assert from 'node:assert/strict';
import {selectedDamage} from '../scripts/analysis-core.mjs';
test('selected support scope excludes unrelated FullDPS and respects minion identity',()=>{
 assert.equal(selectedDamage({output:{FullDPS:999,CombinedDPS:10}}).value,10);
 assert.equal(selectedDamage({main_skill:{minion:true},output:{FullDPS:999,CombinedDPS:20},minion_output:{CombinedDPS:30}}).value,30);
 assert.equal(selectedDamage({main_skill:{minion:true},output:{FullDPS:999}}).value,null);
 assert.equal(selectedDamage({output:{FullDPS:999,CombinedDPS:0}}).value,0);
});
