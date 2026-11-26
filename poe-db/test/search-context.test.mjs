import test from 'node:test';
import assert from 'node:assert/strict';
import {beamSearch,dependentPackages} from '../scripts/design-search.mjs';
import {requestScore,trajectoryBefore,trajectoryAfter,xmlIdentity} from '../scripts/design-search-context.mjs';
test('request steers beam toward damage or defence while preserving hard resource validity',()=>{
 const seed={key:'seed',values:{dps:100,ehp:100,maxhit:100,mana:1},architecture:'base'};
 const states={damage:{key:'damage',values:{dps:200,ehp:100,maxhit:100,mana:1},architecture:'damage'},defence:{key:'defence',values:{dps:100,ehp:200,maxhit:200,mana:1},architecture:'defence'}};
 const search=request=>beamSearch({seeds:[seed],evaluate:(p,m)=>p?states[m.id]:m,propose:()=>[{id:'damage'},{id:'defence'}],budget:3,rounds:1,width:3,keep:0,score:(s,b)=>requestScore(request,s,b)});
 assert.equal(search({preferences:{priority:'boss_dps'}}).best.key,'damage');
 assert.equal(search({preferences:{priority:'ehp'}}).best.key,'defence');
 assert.equal(search({preferences:{priority:'boss_dps'},minimum_requirements:{ehp:190}}).best.key,'defence');
 assert(requestScore({preferences:{priority:'cost'}},{values:{cost:null}},seed)<requestScore({preferences:{priority:'cost'}},{values:{cost:10}},seed));
});
test('trajectory preserves pre-result changes including mastery effect and unknown deltas',()=>{
 const move={id:'mastery',kind:'mastery',changes:{masteries:[{node:42,effect:123}]}};
 const row=trajectoryBefore({parent:{key:'parent',values:{dps:100,mana:null}},move,input:'xml',request:{}});
 assert.equal(row.status,'pending');assert.equal(row.move.changes.masteries[0].effect,123);
 trajectoryAfter(row,{snapshot:{xml:'next',key:'next',checks:{resources:{status:'unknown'}},validation:{valid:true}},run:{engine:'pinned'},values:{dps:120,mana:5}});
 assert.equal(row.delta.dps,20);assert.equal(row.delta.mana,null);assert.equal(row.parent_xml_sha256,xmlIdentity('xml'));assert.equal(row.training_eligible,false);
});

test('joint route jewel equipment package uses existing merger and bounded coverage',()=>{const coverage={};const moves=[{id:'route',kind:'tree',resource:'tree',changes:{add_nodes:[42]}},{id:'jewel',kind:'jewel',resource:'jewel:42',changes:{socket_jewels:[{node:42,text:'jewel'}]}},{id:'item',kind:'item',resource:'item:Helmet',changes:{replace_items:[{slot:'Helmet',text:'helmet'}]}}];const result=dependentPackages(moves,{coverage,jointLimit:12});const joint=result.find(m=>m.members.length===3);assert(joint);assert.deepEqual(joint.changes.add_nodes,[42]);assert.equal(coverage.joint_construction.attempted,1);assert.equal(coverage.joint_construction.omitted,0);
 // E0: off by default until E4 measures it.
 const off={};assert(!dependentPackages(moves,{coverage:off}).some(m=>m.members.length===3&&m.members.includes('route')&&m.members.includes('jewel')));assert.equal(off.joint_construction.attempted,0);assert.ok(off.joint_construction.disabled);});

test('mandatory capped resistances guide exploration without treating unknown as capped',()=>{const start={values:{dps:100}};const values={dps:100,FireResist:75,FireResistMax:75,ColdResist:75,ColdResistMax:75,LightningResist:75,LightningResistMax:75};const request={mandatory:{resistances_capped:true}};assert(requestScore(request,{values},start)>requestScore(request,{values:{...values,FireResist:30}},start));assert(requestScore(request,{values},start)>requestScore(request,{values:{dps:100}},start));});

test('encounter constraints never accept generic DPS proxy',()=>{const request={minimum_requirements:{boss_dps:100}};const base={values:{dps:1000}};assert(requestScore(request,base,base)<requestScore(request,{values:{dps:1000,boss_dps:100}},base));});
