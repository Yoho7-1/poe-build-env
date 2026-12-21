import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeSeedRow,authorLinkWithinLimit} from '../scripts/design-seed.mjs';
import {authorActionIdentity} from '../scripts/design-generate.mjs';

test('whole-link transfer replaces only the verified selected author action and keeps provider revalidation',()=>{
 const group={index:1,gems:[{name:'Author',skill_id:'Author',level:21,quality:23},{name:'Support',skill_id:'Support',level:20,quality:20}]};
 const table=new Map([['Author',{grantedEffectId:'Author'}],['Target',{grantedEffectId:'Target'}],['Support',{grantedEffectId:'Support'}]]);
 const r=authorActionIdentity(group,{id:'Target',name:'Target',natural_max_level:20},{active_skills:[{main:true,group:1,id:'Author'}]},table);
 assert.equal(r.same_action,false);assert.equal(r.relation,'requires_provider_revalidation');assert.equal(r.gems,null);
 assert.deepEqual(r.adapted_gems.map(g=>g.name),['Target','Support']);
 assert.equal(authorActionIdentity(group,{id:'Target',name:'Target'},{active_skills:[]},table).adapted_gems,null);
 assert.equal(group.gems[0].name,'Author');
});
test('open request retains only a native action already eligible in its candidate pool',()=>{
 const row={skill:'Surrogate',ascendancy:'A',form:'spell_hit'},native={...row,skill:'Native',avoided:[],themes_missing:[]},seed={main_skill:'Native'};
 assert.equal(nativeSeedRow(row,seed,[native],{skill:null}),native);
 assert.equal(nativeSeedRow(row,seed,[native],{skill:'Surrogate'}),row);
 for(const changed of [{ascendancy:'B'},{form:'minion'},{avoided:['trap']},{themes_missing:['fire']}])assert.equal(nativeSeedRow(row,seed,[{...native,...changed}],{skill:null}),row);
 assert.equal(nativeSeedRow(row,seed,[],{skill:null}),row);
});
test('overflow removal retains real supports, active providers and ordinary full links',()=>{
 const main={name:'Main',level:20,quality:20},real={name:'Support',level:20,quality:20},extra={name:'Extra',level:1,quality:0},names=new Set(['Support','Extra']);
 assert.deepEqual(authorLinkWithinLimit([main,real,extra],2,names),{gems:[main,real],dropped:[extra]});
 assert.deepEqual(authorLinkWithinLimit([main,real,extra],3,names).dropped,[]);
 assert.deepEqual(authorLinkWithinLimit([main,real,{...extra,quality:20}],2,names).dropped,[]);
 assert.equal(authorLinkWithinLimit([main,real,{...extra,name:'Provider'}],2,names).gems.length,3);
});
