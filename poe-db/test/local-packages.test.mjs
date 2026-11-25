import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {loadPlans,rankPackages,finalizeKits} from '../scripts/price-finalize.mjs';
import {hardFilters} from '../scripts/design-blueprint.mjs';
import {readBuild} from '../scripts/analysis-candidates.mjs';
import {projectRoot} from '../scripts/workspace.mjs';
test('package dependencies, Pareto preferences and unknown mandatory criteria',()=>{
 const base='example',hash=createHash('sha256').update(base).digest('hex');
 const data={schema:'poe-local-plans/1',base_sha256:hash,plans:[{id:'paired',steps:[{id:'weapon',resources:['Weapon 1'],changes:{replace_items:[]}},{id:'gems',requires:['weapon'],resources:['skills'],changes:{skills:{}}}]}]};
 assert.equal(loadPlans(data,base).length,1);assert.throws(()=>loadPlans(data,'other'),/base_sha256/);
 const bad=structuredClone(data);bad.plans[0].steps[1].resources=['Weapon 1'];assert.throws(()=>loadPlans(bad,base),/conflict/);
 const row=(index,cost,power)=>({index,eligible:true,ledger:{exact_chaos:{high:cost}},metrics:{boss_dps:power,weakest_max_hit:power,ehp:power}});
 const rows=[row(0,10,10),row(1,20,30),row(2,30,20)];assert.equal(rankPackages(rows,'boss_dps').selected,1);assert.equal(rankPackages(rows,'cost').selected,0);assert.deepEqual(rankPackages(rows).pareto,[0,1]);
 assert(hardFilters({dps:1},{mandatory:{mana_sustained:true}}).some(x=>x.status==='unknown'));
});
test('real local bundle applies gem change, verifies export and enforces request',()=>{
 const base=path.join(projectRoot,'research/lab/designs/s7-smoke/prototypes/boneshatter--juggernaut.xml');
 if(!fs.existsSync(base))return;
 const input=fs.readFileSync(base,'utf8'),build=readBuild(base),main=build.groups.find(g=>g.index===build.main_socket_group),gem=main.gems[0];
 const plans={schema:'poe-local-plans/1',base_sha256:createHash('sha256').update(input).digest('hex'),plans:[{id:'gem19',steps:[{id:'gem',resources:['skills'],changes:{skills:{groups:[{group:main.index,replace_gems:[{gem:gem.index,name:gem.name,level:19,quality:gem.quality}]}]}}}]}]};
 const request={schema:'poe-design-request/1',classes:[{ascendancy:'Juggernaut'}],themes:[],avoid_themes:[],level:95,map_tier:16,minimum_requirements:{boss_dps:1e99},mandatory:{mana_sustained:true},preferences:{priority:'boss_dps'}};
 const out=path.join(projectRoot,'research/lab/designs/s10-test-'+Date.now());
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'plans.json'),JSON.stringify(plans,null,2));
 const result=finalizeKits({xml:base,plans,quotes:path.join(projectRoot,'research/lab/designs/s8-final/quotes.json'),out,request,budgetChaos:25});
 assert.equal(result.alternatives.length,2);assert.equal(result.selected,null);
 const alt=result.alternatives[1];assert.equal(alt.export_valid,true);assert(alt.failures.some(f=>f.code==='minimum_boss_dps'));assert(alt.encounters.boss);
 assert.equal(readBuild(path.resolve(projectRoot,alt.xml)).groups.find(g=>g.index===main.index).gems[0].level,19);
});
test('local generate runs the robustness stage on the selected XML only',async()=>{
 const {generateLocalPackages}=await import('../scripts/design-generate.mjs');
 const base=path.join(projectRoot,'research/lab/designs/s7-smoke/prototypes/boneshatter--juggernaut.xml'),quotes=path.join(projectRoot,'research/lab/designs/s8-final/quotes.json');
 if(!fs.existsSync(base)||!fs.existsSync(quotes))return;
 const input=fs.readFileSync(base,'utf8'),build=readBuild(base),main=build.groups.find(g=>g.index===build.main_socket_group),gem=main.gems[0];
 const plans={schema:'poe-local-plans/1',base_sha256:createHash('sha256').update(input).digest('hex'),plans:[{id:'gem19',steps:[{id:'gem',resources:['skills'],changes:{skills:{groups:[{group:main.index,replace_gems:[{gem:gem.index,name:gem.name,level:19,quality:gem.quality}]}]}}}]}]};
 const request={schema:'poe-design-request/1',classes:[{ascendancy:'Juggernaut'}],themes:[],avoid_themes:[],level:95,map_tier:16,budget:{amount:25,currency:'chaos'},minimum_requirements:{boss_dps:500000},local_base_xml:base,local_plans:plans,robustness:{budget_calcs:4}};
 assert.throws(()=>generateLocalPackages({request:{...request,robustness:{budget_calcs:1}},localPrices:quotes,out:path.join(projectRoot,'research/lab/designs/s11-rob-bad-'+Date.now()),budgetCalcs:20}),/budget_calcs/);
 const r=generateLocalPackages({request,localPrices:quotes,out:path.join(projectRoot,'research/lab/designs/s11-rob-test-'+Date.now()),budgetCalcs:20});
 assert.equal(r.selected,'local-1');
 // Four calculations: baseline + replay + map boss; rare does not fit, so the mandatory rare scenario is missing.
 assert.equal(r.robustness.status,'partial');assert(r.robustness.budget.used<=4);
 assert.equal(r.robustness.criteria.minimum_boss_dps.status,'pass');assert.notEqual(r.robustness.overall,'fail');
 assert(fs.existsSync(path.resolve(projectRoot,r.robustness.report)));
});
