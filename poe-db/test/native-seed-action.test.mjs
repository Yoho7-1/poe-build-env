import test from 'node:test';
import assert from 'node:assert/strict';
import {nativeSeedRow,authorLinkWithinLimit} from '../scripts/design-seed.mjs';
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
