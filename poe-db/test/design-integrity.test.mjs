import test from 'node:test';import assert from 'node:assert/strict';
import {packAuraGroups,socketGroupIssues,physicalSocketPlans,socketedItemText,trimHandAddedGems} from '../scripts/design-sockets.mjs';
import {growTree,masteryCandidates,masteryReserveFor,clusterReserveFor} from '../scripts/design-generate.mjs';
import {ordinaryJewelTexts,KIT_TIER,itemKit} from '../scripts/design-kit.mjs';
import {regrowWith} from '../scripts/design-layers.mjs';

test('tree regrowth retains installed jewel sockets as connected forced routes',()=>{
 const t={nodes:new Map([[12,{eligibility:'tree_defined',group:1}],[99,{eligibility:'expansion'}]])};let args;
 regrowWith({ctx:{CLUSTER_RESERVE:12,prototypeChanges:(r,q,t,g,a)=>{args=a;return {changes:{tree:{allocate:[12]}}};}},row:{},request:{},t,gems:null,proto:{},finalChanges:{tree:{allocate:[12]},jewels:[{node:12},{node:99}]}},[7]);
 assert.deepEqual(args.force,[7,12]);
});
test('three plain auras share one Enlighten; main and trigger arrangements stay separate',()=>{
 const gems=new Map(['A','B','C'].map(name=>[name,{name,types:['Aura'],is_support:false}]));
 const main={main:true,label:'Main',slot:'Body Armour',gems:[{name:'Attack'}]};
 const input=[main,...['A','B','C'].map((name,i)=>({label:name,slot:['Helmet','Gloves','Boots'][i],gems:[{name},{name:'Enlighten',level:3}]}))];
 const output=packAuraGroups(input,gems);assert.equal(output.length,2);assert.equal(output[0],main);
 assert.equal(output[1].gems.length,4);assert.equal(output[1].gems.filter(x=>x.name==='Enlighten').length,1);assert.deepEqual(socketGroupIssues(output),[]);
 assert.ok(socketGroupIssues([{slot:'Gloves',gems:Array(5).fill({name:'A'})}]).some(x=>x.code==='socket_capacity'));
 assert.ok(socketGroupIssues([{main:true,gems:[{name:'Attack'}]}]).some(x=>x.code==='unassigned_main_sockets'));
});
test('masteries require an allocated notable; rare archetypes still reserve mastery and cluster probes',()=>{
 const t={nodes:new Map([[1,{type:'normal',group:1}],[2,{type:'notable',group:1}],[3,{type:'mastery',id:3,group:1,mastery_effects:[{effect:7,stats:['life']}]}]])};
 assert.equal(masteryCandidates(t,[1]).length,0);assert.equal(masteryCandidates(t,[2]).length,1);
 assert.ok(masteryReserveFor({ascendancy:'Unknown'},{types:[]},[])>=2);assert.ok(clusterReserveFor({ascendancy:'Unknown'},{types:[]},[])>0);
});
test('tree scores the entire connected route instead of only its endpoint',()=>{
 const node=(id,type,links,value)=>({id,type,links,value,name:String(id),group:1,eligibility:'tree_defined',ascendancy:null});
 const t={nodes:new Map([[1,node(1,'class_start',[2,4],0)],[2,node(2,'normal',[1,3],4)],[3,node(3,'notable',[2],5)],[4,node(4,'notable',[1],4.1)]])};
 const r=growTree(t,{start:1},{budget:2,valueOf:n=>({value:n.value,axes:[]})});assert.deepEqual(r.allocate,[2,3]);assert.equal(r.unspent,0);
});
test('ordinary jewels use legal mid-roll rare items without corruptions',()=>{
 const jewels=ordinaryJewelTexts([{axis:'life',pattern:/maximum Life/i,weight:1}],null);assert.ok(jewels.length);
 for(const j of jewels){assert.match(j.text,/Rarity: RARE/i);assert.doesNotMatch(j.text,/Corrupted/);}
 assert.equal(KIT_TIER,3);
 const kit=itemKit({attr:'int',family:'caster',damageTypes:['Fire'],form:'hit'});for(const i of kit.replace_items)assert.doesNotMatch(i.text,/^Corrupted$/m); // the corruption line, not "Corrupted Blood" immunity
});
test('long-range strategy escapes a nearby greedy trap within the same point budget',()=>{
 const node=(id,type,links,value)=>({id,type,links,value,name:String(id),group:1,eligibility:'tree_defined',ascendancy:null});
 const t={nodes:new Map([[1,node(1,'class_start',[2,3],0)],[2,node(2,'notable',[1],5)],[3,node(3,'normal',[1,4],0)],[4,node(4,'notable',[3,5],6)],[5,node(5,'notable',[4],6)]])};
 const run=strategy=>growTree(t,{start:1},{budget:3,strategy,valueOf:n=>({value:n.value,axes:[]})}).allocate;
 const score=ids=>ids.reduce((sum,id)=>sum+t.nodes.get(id).value,0);
 assert.equal(score(run('efficient')),11);assert.equal(score(run('coverage')),12);
 assert.equal(run('coverage').length,3);
});
test('socket layouts contain actual gem colours and separate unlinked groups',()=>{
 const gems=new Map([['A',{name:'A',colour:'r'}],['B',{name:'B',colour:'g'}],['C',{name:'C',colour:'b'}]]);
 const plans=physicalSocketPlans([{slot:'Gloves',gems:[{name:'A'},{name:'B'}]},{slot:'Gloves',gems:[{name:'C'}]}],gems);
 assert.deepEqual(plans,[{slot:'Gloves',sockets:'W-W W'}]);
 const text=socketedItemText('Rarity: RARE\nTest\nGloves\nImplicits: 0\n+10 Life','R-G B');
 assert.match(text,/Sockets: R-G B\nImplicits:/);assert.equal(socketedItemText(text,'B-B').match(/Sockets:/g).length,1);
});

test('class socket table applies to scratch only; seeds use physical sockets',()=>{
 const groups=[{slot:'Gloves',gems:Array(3).fill({name:'A'})},{slot:'Gloves',gems:Array(2).fill({name:'B'})}];
 assert.ok(socketGroupIssues(groups).some(x=>x.code==='socket_capacity'));
 assert.deepEqual(socketGroupIssues(groups,{physical:true}),[]);
 assert.ok(socketGroupIssues([{slot:'Helmet',gems:[{name:'Enlighten'},{name:'Enlighten'}]}],{physical:true}).some(x=>x.code==='duplicate_enlighten'));
});

test('seed: hand-added level 1 / quality 0 gems beyond the slot sockets are dropped, real gems are kept', () => {
  const g = (name, level = 20, quality = 20) => ({ name, level, quality });
  const groups = [{ slot: 'Gloves', gems: [g('Herald of Ash'), g('Enlighten', 3, 0), g('Herald of Ice'), g('Arrogance'), g('Added Fire Damage', 1, 0)] },
    { slot: 'Helmet', gems: [g('A'), g('B'), g('C'), g('D'), g('E')] }];
  const r = trimHandAddedGems(groups, slot => ({ Gloves: 4, Helmet: 4 })[slot]);
  assert.deepEqual(r.dropped, [{ slot: 'Gloves', gem: 'Added Fire Damage' }]);
  assert.equal(r.groups[0].gems.length, 4);
  assert.equal(r.groups[1].gems.length, 5); // excess is a real gem: left for the physical check
  assert.equal(groups[0].gems.length, 5);   // input not mutated
  assert.equal(trimHandAddedGems(groups, () => null).dropped.length, 0);
});

test('seed: the main group counts toward the slot but is never cut; dropGroups removes whole author groups last first', () => {
  const g = (name, level = 20, quality = 20) => ({ name, level, quality });
  const groups = [{ slot: 'Weapon 2', main: true, gems: [g('Main'), g('Sup', 1, 0)] }, { slot: 'Weapon 2', label: 'cwdt', gems: [g('A'), g('B')] }, { slot: 'Weapon 2', gems: [g('C'), g('D', 4, 0)] }];
  const keep = trimHandAddedGems(groups, () => 3);
  assert.equal(keep.groups.length, 3); assert.deepEqual(keep.dropped, []); assert.deepEqual(keep.dropped_groups, []);
  const r = trimHandAddedGems(groups, () => 3, { dropGroups: true });
  assert.deepEqual(r.dropped_groups.map(x => x.gems), [['C', 'D'], ['A', 'B']]);
  assert.deepEqual(r.groups.map(x => x.gems.length), [2]); // main untouched, its level-1 gem kept
});

test('audit #5: scratch socket cap comes from the slot item base, the slot table is the fallback',()=>{
 const item=base=>`Rarity: RARE\nTest Item\n${base}\nItem Level: 84`;
 const four={slot:'Weapon 1',gems:Array(4).fill({name:'A'})},six={slot:'Weapon 1',gems:Array(6).fill({name:'A'})};
 assert.ok(socketGroupIssues([four],{items:new Map([['Weapon 1',item('Imbued Wand')]])}).some(x=>x.code==='socket_capacity'));
 assert.deepEqual(socketGroupIssues([six],{items:new Map([['Weapon 1',item('Imperial Staff')]])}),[]);
 assert.deepEqual(socketGroupIssues([six]),[]);
 assert.ok(socketGroupIssues([{slot:'Weapon 2',gems:Array(4).fill({name:'A'})}]).some(x=>x.code==='socket_capacity'));
});
