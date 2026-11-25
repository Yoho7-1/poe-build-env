import test from 'node:test';import assert from 'node:assert/strict';
import {beamSearch,packages,paretoStates,itemProposalScore} from '../scripts/design-search.mjs';
const values=dps=>({dps,ehp:100,maxhit:100,mana:1});
test('beam retains temporary losses and finds a two-component synergy missed by greedy',()=>{
 const evaluate=(parent,move)=>{const bits=(parent?.bits??0)|(move.bits??0);return {key:String(bits),bits,values:values([100,90,80,160][bits]),valid:true,admissible:true};};
 const propose=state=>[{id:'item',kind:'item',bits:1},{id:'tree',kind:'tree',bits:2}].filter(m=>!(state.bits&m.bits));
 const args={seeds:[{bits:0}],evaluate,propose,budget:12,rounds:3,width:3};
 const greedy=beamSearch({...args,mode:'greedy'}),beam=beamSearch({...args,mode:'beam'});
 assert.equal(greedy.best.values.dps,100);assert.equal(beam.best.values.dps,160);
 assert.ok(beam.used<=12);assert.ok(beam.archive.some(s=>s.values.dps<100));
});
test('final safety constraints reject profitable damage with a defence regression',()=>{
 const result=beamSearch({seeds:[{}],budget:5,width:3,rounds:2,evaluate:(parent)=>({key:parent?'bad':'start',values:parent?{...values(200),maxhit:50}:values(100),valid:true,admissible:true}),propose:()=>[{id:'bad',kind:'item'}]});
 assert.equal(result.best.key,'start');assert.ok(result.used<=5);
});
test('packages allow different slots and tree/item synergy but never conflicting writes',()=>{
 const a={id:'a',kind:'item',resource:'Belt',changes:{replace_items:[{slot:'Belt',text:'A'}]}};
 const b={id:'b',kind:'item',resource:'Helmet',changes:{replace_items:[{slot:'Helmet',text:'B'}]}};
 const c={id:'c',kind:'tree',resource:'tree',changes:{tree:{allocate:[1]}}};
 assert.equal(packages([a,b,c],10).length,3);
 assert.equal(packages([a,{...b,resource:'Belt'}]).length,0);
});
test('Pareto retains alternative damage/defence tradeoffs and removes dominated states',()=>{
 const states=[{values:values(100)},{values:{...values(90),maxhit:120}},{values:values(80)}];
 assert.deepEqual(paretoStates(states),states.slice(0,2));
});
test('evaluation exceptions consume budget and do not lose the valid initial state',()=>{
 let count=0;const result=beamSearch({seeds:[{}],budget:4,width:2,rounds:2,evaluate:parent=>{count++;if(parent)throw Error('invalid package');return {key:'initial',values:values(100),valid:true};},propose:()=>Array.from({length:10},(_,i)=>({id:String(i),kind:'tree'}))});
 assert.equal(result.best.key,'initial');assert.ok(count<=4);assert.equal(result.used,count);assert.ok(result.errors.length);
});
test('item preselection distinguishes mod magnitudes and uses context hints instead of catalog order',()=>{
 const axes=[{axis:'life',pattern:/maximum Life/i,weight:1}],item=(name,n)=>({generated:{name},changes:{replace_items:[{text:`Rarity: UNIQUE\n${name}\nBase\n+${n} to maximum Life`}]}});
 assert.ok(itemProposalScore(item('Z',100),axes,null)>itemProposalScore(item('A',5),axes,null));
 assert.ok(itemProposalScore(item('A',5),axes,null,new Map([['A',2]]))>itemProposalScore(item('A',5),axes,null));
});
