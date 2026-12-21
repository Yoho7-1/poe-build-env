import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {components,DOT_CAP,goalProgress,targetConfig,targetMatches} from '../scripts/design-objectives.mjs';
import {hardFilters,assertSupportedCriteria} from '../scripts/design-blueprint.mjs';
import {diverseStarts,gemEdges,directedAxes,directedSupports} from '../scripts/design-directions.mjs';
import {growTree,terminationReason} from '../scripts/design-generate.mjs';
import {loadTree} from '../scripts/tree-graph.mjs';
import {probePackages,paymentPlans,equipmentPlans,assessPackage} from '../scripts/design-packages.mjs';
import {kitPlan} from '../scripts/design-kit.mjs';
import {requestScore} from '../scripts/design-search-context.mjs';
import {nearestMiss,prototypeHandoff} from '../scripts/design-workflow.mjs';
import {REQUIRED_DELIVERY_CHECKS} from '../scripts/build-feasibility.mjs';
import {calculationControl} from '../scripts/calculation-control.mjs';
import {scenarioMetrics} from '../scripts/design-robustness.mjs';
import {catalogTargets} from '../scripts/design-uniques.mjs';
import {targetConditions} from '../scripts/design-metrics.mjs';

const request={target_scenario:'pinnacle',minimum_requirements:{ignite_dps:DOT_CAP,ehp:70000}};
test('catalog retrieval respects availability, family and fixed lines only',()=>{
 const item={item_class:'Quiver',availability:{status:'source_asserted_obtainable'},effects:{explicit_fixed:'chance to Ignite'},name:'conditional'};
 const rows=[item,{...item,name:'old',availability:{status:'reference_only'}},{...item,name:'random',effects:{explicit_random:'chance to Ignite'}}];
 const axes=directedAxes({types:['Attack']},request,'reach');
 assert.deepEqual(catalogTargets(rows,axes,'Bow').map(x=>x.name),['conditional']);
 assert.deepEqual(catalogTargets(rows,axes,'caster'),[]);
});
test('selected preset rejects custom modifiers and reports conditional inputs',()=>{
 const m={dps:1,target_config:targetConfig(request),target_conditions:targetConditions({config:{customMods:'boost',skillStage:4}})};
 assert.equal(hardFilters(m,request)[0].code,'target_custom_modifiers');
 assert.equal(m.target_conditions.declared.skillStage,4);
 assert.equal(m.target_conditions.utility_cycle,'not_modelled');
});
test('component scopes stay distinct, missing or per-stack poison never pays a total',()=>{
 const m=components({TotalDPS:50,CombinedDPS:999,PoisonDPS:25,IgniteDPS:10,TotalDotDPS:11,FullDPS:120});
 assert.equal(m.poison_dps,null);
 assert.equal(components({TotalPoisonDPS:45}).poison_dps,45);
 assert.equal(m.ignite_dps,10);
 assert.equal(m.total_dot_dps,11);
 assert.equal(m.full_dps,120);
 assert.equal(m.hit_dps,50);
 assert.equal(m.bleed_dps,null);
 assert.equal(components({TotalDotDPS:1e10}).total_dot_dps,DOT_CAP);
 assert.equal(components({PhysicalMaximumHitTaken:400}).physical_max_hit,400);
});
test('cap alias is canonical and never rounded up',()=>{
 const r={minimum_requirements:{ignite_dps:'dot_cap'}};
 assertSupportedCriteria(r);
 assert.equal(r.minimum_requirements.ignite_dps,DOT_CAP);
 assert.throws(()=>assertSupportedCriteria({minimum_requirements:{bleed_dps:DOT_CAP+1}}));
 assert.throws(()=>assertSupportedCriteria({minimum_requirements:{life:'dot_cap'}}));
 assert.equal(hardFilters({dps:1,ignite_dps:DOT_CAP-0.01},r)[0].status,'fail');
 assert.equal(hardFilters({dps:1},r)[0].status,'unknown');
 assert.deepEqual(hardFilters({dps:1,ignite_dps:DOT_CAP},r),[]);
});
test('enemy must match the measured preset, scenario rows cannot borrow a component',()=>{
 assert.throws(()=>targetConfig({target_scenario:'typo'}));
 assert.equal(targetMatches(request,targetConfig({target_scenario:'uber'})),false);
 assert.equal(targetMatches(request,targetConfig(request)),true);
 assert.equal(hardFilters({dps:1,ignite_dps:DOT_CAP,ehp:70000},request)[0].code,'target_scenario_mismatch');
 const m=scenarioMetrics({ignite_dps:100},{damage:{},defence:{}},{kind:'rare'});
 assert.equal(m.ignite_dps,null);
});
test('search stops rewarding excess over a floor and marks missing coverage',()=>{
 const min={ignite_dps:100,ehp:200};
 assert.equal(goalProgress({ignite_dps:101,ehp:200},min).score,1);
 assert.equal(goalProgress({ehp:200},min).known,false);
 const score=x=>requestScore({minimum_requirements:min},{values:{ignite_dps:x,ehp:200}},{values:{}});
 assert.ok(score(100)>score(50));
 assert.equal(score(100),score(200));
});
test('only recognised source stats yield directed edges, with no minion leakage',()=>{
 const edges=gemEdges({static:{stats:[{id:'added_physical_damage_to_attacks_equal_to_%_maximum_mana'},
  {id:'skill_base_chaos_damage_%_maximum_energy_shield'},{id:'base_nonlethal_fire_damage_%_of_maximum_life_taken_per_minute'},
  {id:'skill_physical_damage_%_to_convert_to_fire'},{id:'added_fire_damage_to_attacks_equal_to_%_maximum_life'}],
  quality_stats:[{stat:'Maximum Stages'},{stat:'more Damage with Ignite'}]}});
 assert.deepEqual(edges.map(e=>e.from),['mana','energy_shield','base_damage','life','quality','quality']);
 assert.equal(directedAxes({edges,types:['Minion']},request,'reach').length,0);
 assert.equal(directedAxes({edges},request,'reach').length,4);
 assert.deepEqual(directedSupports([{name:'Cold Damage'},{name:'Burning Damage'}],request),[{name:'Burning Damage'}]);
});
test('bounded multistart retains distinct successful trees only',()=>{
 const a={id:'a',tree_strategy:'reach',screen_dps:1}, b={...a,tree_strategy:'efficient'};
 const rows=[a,b,{...a,tree_strategy:'coverage',screen_failure:'invalid'}];
 assert.equal(diverseStarts([a],rows,3,300).length,1);
 assert.deepEqual(diverseStarts([a],rows,3,3000).map(x=>x.id),['a','a--efficient']);
 assert.equal(terminationReason([],3,300).reason,'insufficient_coverage');
 assert.equal(terminationReason([],300,300).reason,'calculation_limit');
 assert.equal(terminationReason([{status:'error'}],4,300).reason,'technical_error');
});
test('multiple choice spends one slot per parent and no extra Ascendancy point',()=>{
 const t=loadTree(),ascendancy='Reliquarian',cls=t.classes.find(c=>c.name==='Scion');
 const tree=growTree(t,cls,{ascendancy,budget:8,valueOf:()=>({value:1,axes:[]})});
 const nodes=tree.allocate.map(id=>t.nodes.get(id)),options=nodes.filter(n=>n.multiple_choice_option);
 assert.ok(options.length>=2);
 assert.equal(nodes.length-options.length,8);
 assert.equal(new Set(options.map(n=>[...n.links][0])).size,options.length);
 assert.ok(options.every(n=>tree.allocate.includes([...n.links][0])));
});
test('DoT quiver intent and conditional equipment state do not mutate a kit',()=>{
 const q=kitPlan({attr:'dex',family:'Bow',attackDot:true}).find(x=>x[0]==='Weapon 2');
 assert.ok(q[2].includes('dot_attack'));
 const t={nodes:new Map([[1,{name:'a',stats:['more per Corrupted Item Equipped']}]])};
 const c={tree:{allocate:[1]},replace_items:[{slot:'Belt',text:'Rarity: RARE\nItem'},{slot:'Boots',text:'Rarity: RARE\nMirrored'}]};
 const [p]=equipmentPlans(c,t,request);
 assert.deepEqual(p.slots,['Belt']);
 assert.equal(p.acquisition,'unknown');
 assert.ok(!c.replace_items[0].text.includes('Corrupted'));
 assert.deepEqual(equipmentPlans(c,t,{...request,budget:{amount:1}}),[]);
});
test('a joint cost support and reservation change can win when both single changes fail',()=>{
 const changes={skills:{add_groups:[{gems:[{name:'Spell'},{name:'Old'}]},{gems:[{name:'Aura'}]}]}};
 const gems=new Map([[1,{name:'Aura',types:['HasReservation']}],[2,{name:'Lifetap',is_support:true,pob_known:true,eligibility:'released_in_client'}]]);
 const simulate=c=>{
  const groups=c.skills.add_groups,name=groups[0].gems[1].name;
  return {output:{ManaCost:10,ManaUnreserved:groups.length===1&&name==='Lifetap'?30:2,
    ManaPerSecondCost:10,ManaRegenRecovery:12,CombinedDPS:100,TotalDPS:100,TotalEHP:200,
    FireResist:75,ColdResist:75,LightningResist:75},applied_supports:[{name}]};
 };
 assert.equal(paymentPlans(changes,gems).length,3);
 const p=probePackages({changes,run:simulate(changes),request:{},gems,limit:4,batch:()=>({get:simulate})});
 assert.equal(p.evidence.selected.edit.to,'Lifetap');
 assert.deepEqual(p.evidence.selected.removed,['Aura']);
 assert.equal(p.evidence.training_eligible,false);
});
test('unpaid utility is repaired only on a new measurement with the main link preserved',()=>{
 const main={gems:[{name:'Spell'},{name:'Support'}]};
 const changes={skills:{add_groups:[main,{gems:[{name:'Curse'}]}]}};
 const run={output:{TotalDPS:100,CombinedDPS:100,TotalEHP:200,ManaCost:2,ManaUnreserved:4,
  ManaPerSecondCost:4,ManaRegenRecovery:8,FireResist:75,ColdResist:75,LightningResist:75},
  applied_supports:[{name:'Support'}],engine_warnings:['You do not have enough Mana to use: Curse']};
 const probe=result=>probePackages({changes,run,request:{},gems:new Map(),limit:2,batch:()=>({get:()=>result})});
 assert.equal(probe(run).evidence.selected,null);
 const fixed=probe({...run,engine_warnings:[]});
 assert.equal(fixed.evidence.selected.kind,'utility_payment');
 assert.deepEqual(fixed.changes.skills.add_groups,[main]);
});
test('balanced packages reject defensive regressions while boss dps can opt into them',()=>{
 const changes={skills:{add_groups:[{gems:[{name:'Spell'},{name:'Support'}]}]}};
 const output={TotalDPS:100,CombinedDPS:100,TotalEHP:200,Life:100,ManaCost:2,ManaUnreserved:4,
  ManaPerSecondCost:4,ManaRegenRecovery:8,FireResist:75,ColdResist:75,LightningResist:75,
  PhysicalMaximumHitTaken:400};
 const initial={output,applied_supports:[{name:'Support'}],engine_warnings:[]};
 const candidate={...initial,output:{...output,TotalDPS:120,CombinedDPS:120,TotalEHP:180,Life:90,
   PhysicalMaximumHitTaken:350}};
 const balanced=assessPackage(candidate,changes,initial,{});
 assert.equal(balanced.valid,false);
 assert.equal(balanced.reason,'defense_regression:ehp');
 const dps=assessPackage(candidate,changes,initial,{preferences:{priority:'boss_dps'}});
 assert.equal(dps.valid,true);
});
test('verified numeric miss stays diagnostic and fails closed on a payment failure or stale XML',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'poe-miss-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const xml=path.join(dir,'a.xml'),state_file=xml+'.json';
 const state={xml:'a',key:'a',scenario:{config:targetConfig(request)},validation:{valid:true,mechanics:{checks:[]}},
   checks:Object.fromEntries(REQUIRED_DELIVERY_CHECKS.map(k=>[k,{status:'pass'}]))};
 fs.writeFileSync(xml,'a');fs.writeFileSync(state_file,JSON.stringify(state));
 const p={id:'a',xml,export_verification:{valid:true,key:'a',state_file},metrics:{ignite_dps:1,ehp:70000},
  failures:[{code:'minimum_ignite_dps',status:'fail'}]};
 assert.equal(nearestMiss([p],request).certified,false);
 assert.equal(prototypeHandoff([p],request),null);
 assert.equal(prototypeHandoff([{...p,failures:[]}],request),null);
 state.checks.resources.status='fail';fs.writeFileSync(state_file,JSON.stringify(state));
 assert.equal(nearestMiss([p],request),null);
 state.checks.resources.status='pass';fs.writeFileSync(state_file,JSON.stringify(state));fs.writeFileSync(xml,'b');
 assert.equal(nearestMiss([p],request),null);
});
test('logical reservations remain separate from engine and cache observations',()=>{
 const c=calculationControl({limit:5});c.reserve([{variants:[{},{}]},{}]);
 c.observe({cache_hit:true});c.observe({cache_hit:false});c.observe({error:'x'});
 assert.equal(c.used,4);
 assert.deepEqual(c.observations,{cache_hits:1,engine_results:1,errors:1});
});
