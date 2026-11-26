import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeChanges} from '../scripts/analysis-upgrades.mjs';
import {beamSearch,dependentPackages,selectStressAlternative,architectureOf,plannedGroups} from '../scripts/design-search.mjs';
import {allocateMoves} from '../scripts/design-local-search.mjs';
import {pointTransfers} from '../scripts/design-point-transfers.mjs';
const values=dps=>({dps,ehp:100,maxhit:100,mana:1});
test('independent Supports and Aura edits merge, while removing the edited gem or group conflicts',()=>{
 const support={id:'support',changes:{skills:{groups:[{group:1,replace_gems:[{gem:2,name:'Added Cold Damage'}]}]}}};
 const aura={id:'aura',changes:{skills:{groups:[{group:2,replace_gems:[{gem:1,name:'Grace'}]}]}}};
 assert.equal(mergeChanges([support,aura]).skills.groups.length,2);
 for(const changes of [{skills:{remove_groups:[1]}},{skills:{groups:[{group:1,remove_gems:[2]}]}}])assert.throws(()=>mergeChanges([support,{id:'conflict',changes}]),/Conflict/);
});
test('canonical transitions and failed attempts are not evaluated twice',()=>{
 let calls=0;const result=beamSearch({seeds:[{id:'seed'}],budget:12,width:2,rounds:4,evaluate:(parent,move)=>{calls++;if(parent)throw Error('known invalid');return {key:'baseline',valid:true,values:values(100)};},propose:()=>[{id:'first',changes:{config:{a:1,b:2}}},{id:'alias',changes:{config:{b:2,a:1}}}]});
 assert.equal(calls,2);assert.equal(result.used,2);assert.ok(result.coverage.duplicate>0);
});
test('three independent operations can recover from two legal temporary losses',()=>{
 const result=beamSearch({seeds:[{bits:0}],budget:24,width:4,rounds:4,evaluate:(parent,move)=>{const bits=(parent?.bits??0)|(move.bits??0);return {bits,key:String(bits),architecture:String(bits),values:values(bits===7?180:100-10*bits),valid:true,admissible:true};},propose:state=>[1,2,4].filter(bit=>!(state.bits&bit)).map(bits=>({id:String(bits),bits,kind:'same-kind'}))});
 assert.equal(result.best.bits,7);
});
test('resource templates include a three-operation package before global truncation',()=>{
 const moves=[{id:'tree',kind:'tree',resource:'tree',resource_solution:true,changes:{tree:{allocate:[9]}}},{id:'aura',kind:'auras',resource:'aura-2',changes:{skills:{groups:[{group:2,replace_gems:[{gem:1,name:'Grace'}]}]}}},{id:'support',kind:'supports',resource:'supports',changes:{skills:{groups:[{group:1,replace_gems:[{gem:2,name:'Inspiration'}]}]}}}];
 assert.ok(dependentPackages(moves).some(m=>m.members.length===3));
});
function graph(){const nodes=new Map();const add=(id,type,links,more={})=>nodes.set(id,{id,type,links:new Set(links),stats:[],eligibility:'tree_defined',group:1,ascendancy:null,...more});add(1,'class_start',[2,5,7]);add(2,'normal',[1,3]);add(3,'notable',[2,4]);add(4,'mastery',[3],{mastery_effects:[{effect:40,stats:[]},{effect:41,stats:['Mana Reservation Efficiency']}]});add(5,'jewel_socket',[1],{expansion:{size:2}});add(7,'notable',[1,8],{group:2});add(8,'mastery',[7],{group:2,mastery_effects:[{effect:80,stats:['Mana Reservation Efficiency']}]});return {nodes};}
test('full tree permits zero-point Mastery replacement, a new group Mastery and a funded Cluster',()=>{
 const t=graph(),moves=pointTransfers({t,cls:{start:1},allocated:new Set([1,2,3,4]),masteries:[{node:4,effect:40}],unspent:0,clusters:[{name:'Test',points:2,text:'Cluster',notables:[]} ]});
 assert.ok(moves.some(m=>m.changes.tree.masteries?.some(x=>x.node===4&&x.effect===41)&&m.points.delta===0));
 assert.ok(moves.some(m=>m.changes.tree.masteries?.some(x=>x.node===8)&&m.changes.tree.deallocate?.length));
 assert.ok(moves.some(m=>m.kind==='cluster'&&m.changes.tree.deallocate?.length&&m.points.delta<=0));
});

test('stress failure of the leader selects the next verified improvement within the reserved quota',()=>{
 const {selected,attempts,omitted}=selectStressAlternative([{key:'flask-dependent'},{key:'independent'},{key:'unseen'}],candidate=>({blocked:candidate.key==='flask-dependent'?['max hit regression']:[],proof:candidate.key}),2);
 assert.equal(selected.candidate.key,'independent');assert.equal(attempts.length,2);assert.equal(omitted,1);
});

test('resource deficit preserves a resource family and still allows other categories at quota one',()=>{
 const pool=[{id:'item',kind:'item',resource:'Helmet'},{id:'mastery',kind:'mastery',resource_solution:true,resource:'tree'},{id:'aura',kind:'auras',proposal_family:'reservation-enlighten',resource:'skills'}];
 const choices=[0,1,2].map(cursor=>allocateMoves(pool,{pressure:'improve',cursor,limit:1,reservationDeficit:true}).moves[0]);
 assert.ok(choices[0].resource_solution||choices[0].proposal_family?.startsWith('reservation-'));assert.ok(choices.some(m=>!m.resource_solution&&!m.proposal_family?.startsWith('reservation-')));
});
test('socket planning uses the remaining original gem indices before appending Enlighten',()=>{
 const build={main_socket_group:1,groups:[{index:1,enabled:true,slot:'Body Armour',gems:[{index:1,name:'Aura',enabled:true},{index:2,name:'Other',enabled:true}]}]};
 const groups=plannedGroups(build,{skills:{groups:[{group:1,remove_gems:[1],replace_gems:[{gem:2,name:'Grace'}],add_gems:[{name:'Enlighten',level:3}]}]}});
 assert.deepEqual(groups[0].gems.map(g=>g.name),['Grace','Enlighten']);assert.equal(build.groups[0].gems.length,2);
});
test('architecture diversity reflects the resulting topology rather than the last proposal kind',()=>{
 const t=graph(),build={class:'Test',ascendancy:'Test',allocated:new Set([1,2,3]),main_socket_group:1,groups:[{index:1,enabled:true,gems:[{name:'Test Skill',enabled:true}]}],slots:new Map(),masteries:[]};
 const a=architectureOf(build,{output:{}},t),b=architectureOf({...build,allocated:new Set([1,7])},{output:{}},t);
 assert.notEqual(a.key,b.key);assert.notDeepEqual(a.descriptor.topology,b.descriptor.topology);
});

test('a reservation-deficient seed can propose an atomic repair but is never accepted through the repair-source flag',()=>{
 const result=beamSearch({seeds:[{id:'seed'}],budget:3,width:2,rounds:1,evaluate:parent=>parent?{key:'fixed',valid:true,admissible:true,values:values(100)}:{key:'invalid',valid:false,admissible:false,repair_source:true,values:values(100)},propose:()=>[{id:'fix',changes:{tree:{masteries:[{node:1,effect:2}]}}}]});
 assert.equal(result.best.key,'fixed');assert.ok(result.pareto.every(s=>s.key!=='invalid'));
});
