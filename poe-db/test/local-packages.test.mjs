import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {loadPlans,rankPackages,finalizeKits,tradeoffReport} from '../scripts/price-finalize.mjs';
import {hardFilters} from '../scripts/design-blueprint.mjs';
import {readBuild} from '../scripts/analysis-candidates.mjs';
import {projectRoot} from '../scripts/workspace.mjs';

// Test outputs live in research/lab/tmp-tests and are removed after the file's tests finish.
const tmpDirs=[];const tmpDir=prefix=>{const base=path.join(projectRoot,'research/lab/tmp-tests');fs.mkdirSync(base,{recursive:true});const d=fs.mkdtempSync(path.join(base,prefix));tmpDirs.push(d);return d;};
test.after(()=>{for(const d of tmpDirs)fs.rmSync(d,{recursive:true,force:true});});

test('package dependencies, Pareto preferences and unknown mandatory criteria',()=>{
 const base='example',hash=createHash('sha256').update(base).digest('hex');
 const data={schema:'poe-local-plans/1',base_sha256:hash,plans:[{id:'paired',steps:[{id:'weapon',resources:['Weapon 1'],changes:{replace_items:[]}},{id:'gems',requires:['weapon'],resources:['skills'],changes:{skills:{}}}]}]};
 assert.equal(loadPlans(data,base).length,1);assert.throws(()=>loadPlans(data,'other'),/base_sha256/);
 const bad=structuredClone(data);bad.plans[0].steps[1].resources=['Weapon 1'];assert.throws(()=>loadPlans(bad,base),/conflict/);
 const row=(index,cost,power)=>({index,eligible:true,ledger:{status:'within_budget',exact_chaos:{high:cost}},metrics:{boss_dps:power,weakest_max_hit:power,ehp:power}});
 const rows=[row(0,10,10),row(1,20,30),row(2,30,20)];assert.equal(rankPackages(rows,'boss_dps').selected,1);assert.equal(rankPackages(rows,'cost').selected,0);assert.deepEqual(rankPackages(rows).pareto,[0,1]);
 assert(hardFilters({dps:1},{mandatory:{mana_sustained:true}}).some(x=>x.status==='unknown'));
 const t=tradeoffReport(rows,[0,1]);assert.equal(t.front_steps[0].chaos,10);assert.equal(t.front_steps[0].chaos_per_10000_boss_dps,5000);assert.equal(t.vs_base.length,2);
 const cheap=tradeoffReport([row(0,30,30),row(1,20,20)],[0,1]);assert.equal(cheap.vs_base[0].chaos_saved_per_10000_boss_dps_lost,10000);
});
test('real local bundle applies gem change, verifies export and enforces request',()=>{
 const base=path.join(projectRoot,'research/lab/designs/s7-smoke/prototypes/boneshatter--juggernaut.xml');
 if(!fs.existsSync(base))return;
 const input=fs.readFileSync(base,'utf8'),build=readBuild(base),main=build.groups.find(g=>g.index===build.main_socket_group),gem=main.gems[0];
 const plans={schema:'poe-local-plans/1',base_sha256:createHash('sha256').update(input).digest('hex'),plans:[{id:'gem19',steps:[{id:'gem',resources:['skills'],changes:{skills:{groups:[{group:main.index,replace_gems:[{gem:gem.index,name:gem.name,level:19,quality:gem.quality}]}]}}}]}]};
 const request={schema:'poe-design-request/1',classes:[{ascendancy:'Juggernaut'}],themes:[],avoid_themes:[],level:95,map_tier:16,minimum_requirements:{boss_dps:1e99},mandatory:{mana_sustained:true},preferences:{priority:'boss_dps'}};
 const out=tmpDir('s10-');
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
 assert.throws(()=>generateLocalPackages({request:{...request,robustness:{budget_calcs:1}},localPrices:quotes,out:tmpDir('rob-bad-'),budgetCalcs:20}),/budget_calcs/);
 const r=generateLocalPackages({request,localPrices:quotes,out:tmpDir('rob-'),budgetCalcs:20});
 assert.equal(r.selected,'local-1');
 // Four calculations: baseline + replay + map boss; rare does not fit, so the mandatory rare scenario is missing.
 assert.equal(r.robustness.status,'partial');assert(r.robustness.budget.used<=4);
 assert.equal(r.robustness.criteria.minimum_boss_dps.status,'pass');assert.notEqual(r.robustness.overall,'fail');
 assert(fs.existsSync(path.resolve(projectRoot,r.robustness.report)));
});
test('local scopes validate bases, reject plans and require an equal useful share',async()=>{
 const {generateLocalScopes}=await import('../scripts/design-generate.mjs');
 const base=path.join(projectRoot,'research/lab/designs/s7-smoke/prototypes/boneshatter--juggernaut.xml');
 if(!fs.existsSync(base))return;
 const req=extra=>({schema:'poe-design-request/1',classes:[],themes:[],avoid_themes:[],level:95,map_tier:16,budget:{amount:25,currency:'chaos'},...extra});
 const out=tmpDir('scopes-bad-');
 assert.throws(()=>generateLocalScopes({request:req({local_base_xml:[base,base]}),localPrices:{},out,budgetCalcs:40}),/distinct/);
 assert.throws(()=>generateLocalScopes({request:req({local_base_xml:[base,'missing.xml']}),localPrices:{},out,budgetCalcs:40}),/distinct existing/);
 const other=path.join(out,'copy.xml');fs.mkdirSync(out,{recursive:true});fs.copyFileSync(base,other);
 assert.throws(()=>generateLocalScopes({request:req({local_base_xml:[base,other],local_plans:{}}),localPrices:{},out,budgetCalcs:40}),/bound to one base/);
 assert.throws(()=>generateLocalScopes({request:req({local_base_xml:[base,other]}),localPrices:{},out,budgetCalcs:10}),/at least 8/);
});
test('opt-in main-skill move switches the main group inside one base and PoB applies it',async()=>{
 const {proposeBuildMoves,normaliseChanges}=await import('../scripts/design-search.mjs');const {loadGems}=await import('../scripts/design-generate.mjs');const {runPob}=await import('../scripts/pob.mjs');
 const fixture=path.join(projectRoot,'poe-db/fixtures/fireball-control.xml'),dir=tmpDir('main-skill-'),two=path.join(dir,'two.xml'),out=path.join(dir,'switched.xml');
 runPob({input:fs.readFileSync(fixture),scenario:'sustained',changes:{skills:{add_groups:[{label:'Second',slot:null,gems:[{name:'Freezing Pulse',level:20,quality:0}]}]}},saveXml:two});
 const gems=loadGems(),run=runPob({input:fs.readFileSync(two),scenario:'sustained'});
 const move=proposeBuildMoves({file:two,run,gems,limit:60,mainSkills:true}).find(m=>m.kind==='main-skill');assert(move,'main-skill move expected');
 const r=runPob({input:fs.readFileSync(two),scenario:'sustained',changes:move.changes,saveXml:out}); // gearless fixture: no sockets to plan, so changes are applied as proposed
 const b=readBuild(out);assert.equal(b.groups.find(g=>g.index===b.main_socket_group).gems[0].name,'Freezing Pulse');assert(r.output);
});
