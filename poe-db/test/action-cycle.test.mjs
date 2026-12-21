import test from 'node:test';
import assert from 'node:assert/strict';
import {selectAction,jointDrain} from '../experiments/action-cycle.mjs';

test('action probe edits only the selected group and rejects ambiguous sets',()=>{
 const group='<Skill mainActiveSkill="1" mainActiveSkillCalcs="1"/>';
 const xml='<SkillSet>'+group+group+'</SkillSet>';
 assert.equal(selectAction(xml,2,2),'<SkillSet>'+group+group.replaceAll('"1"','"2"')+'</SkillSet>');
 assert.throws(()=>selectAction(xml+xml,1,1));
 assert.throws(()=>selectAction(xml,3,1));
 assert.throws(()=>selectAction(xml,1,0));
});
test('channel and trigger consume a common pool, regeneration counts once',()=>{
 const action=(rate,channel)=>({channel,triggered:!channel,costs:{Mana:{continuous:rate}},
   resources:{mana:{recovery:{regen:70},regen_known:true,payment:{available_pool:100}}}});
 const a=action(60,true), b=action(15,false);
 assert.equal(jointDrain([a,b]).resources.Mana.regen_minus_cost,-5);
 assert.equal(jointDrain([a,b]).resources.ES.cost_per_second,null);
 assert.equal(jointDrain([a,a]),null);
 b.resources.mana.payment.available_pool=101;
 assert.equal(jointDrain([a,b]).resources.Mana.regen_minus_cost,null);
 b.costs.Mana.continuous=null;
 assert.equal(jointDrain([a,b]).resources.Mana.cost_per_second,null);
});
