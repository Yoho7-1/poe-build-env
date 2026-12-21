import test from 'node:test';
import assert from 'node:assert/strict';
import {rareAcquisition} from '../scripts/design-acquisition.mjs';
import {craftEstimate,attachCraftEstimates,POLICIES} from '../scripts/craft-estimate.mjs';
import {loadCatalog,currencyName} from '../experiments/craft-lab/v2/catalog.mjs';
import {train} from '../experiments/craft-lab/v2/training.mjs';

const helmet=['Rarity: RARE','Test Rare','Hubris Circlet','Item Level: 84','Quality: 0','Sockets: B-B-B-B','Implicits: 2',
 '{exarch}14% of Physical Damage taken Recouped as Life','{eater}24% increased Attack Damage',
 '+107 to maximum Life','+39% to Fire Resistance','+39% to Cold Resistance','+40 to Intelligence'].join('\n');
const base=rareAcquisition(helmet,{slot:'Helmet'});
const withTarget=all=>({...base,craftsim_scenario:{...base.craftsim_scenario,target:{all}}});
const easy=withTarget([base.craftsim_scenario.target.all[0]]);
const opts={episodes:10,seed:7,max_steps:25};

test('estimate is deterministic, matches craftsim train and stays estimated',()=>{
 const a=craftEstimate(easy,opts),b=craftEstimate(easy,opts);
 assert.deepEqual(a,b);
 assert.equal(a.game_validated,false);assert.equal(a.model.id,'craft-lab-v2');assert.equal(a.policy,'alch_chaos');assert.equal(a.seed,7);assert.equal(a.episodes,10);
 assert(a.contract);assert(a.rules.length&&a.rules.every(r=>r.confidence));assert(a.rules.some(r=>r.id==='orb.chaos'));
 // Same loop as `craftsim train`: identical outcomes and spending.
 const {seed:_s,...start}=easy.craftsim_scenario;
 const t=train(loadCatalog(),{start,policy:POLICIES.alch_chaos},{episodes:10,seed:7,max_steps:25});
 assert.deepEqual(a.simulation.outcomes,t.outcomes);assert.deepEqual(a.simulation.total_spent,t.total_spent);
 assert(a.success_rate>0);assert.equal(a.status,'estimated');assert.equal(a.cost.class,'estimated');
 assert.notEqual(a.cost.class,'exact');assert.equal(a.cost.units,'craftsim_currency_counts');
 assert(a.cost.per_success['Chaos Orb']>0);assert.equal(a.cost.chaos.chaos,null);assert.equal(a.cost.chaos.reason,'no_price_context');
 assert.deepEqual(a.never,['exact','within_budget']);assert.equal('within_budget' in a.cost||'budget' in a,false);
 assert.notDeepEqual(craftEstimate(easy,{...opts,seed:8}).simulation.total_spent,a.simulation.total_spent);
});

test('impossible or missing targets give unknown, never a cost',()=>{
 // Weapon-only affix type on a helmet: no episode can succeed.
 const e=craftEstimate(withTarget([{min_tier:[{type:'LocalPhysicalDamagePercent',tier:1}]}]),{episodes:4,seed:1,max_steps:10});
 assert.equal(e.status,'unknown');assert.equal(e.cost.class,'unknown');assert.equal(e.cost.per_success,null);assert.equal(e.success_rate,0);
 assert(e.simulation.spent_all_attempts['Chaos Orb'].mean>0);
 assert.equal(craftEstimate({...base,complete:false}).status,'not_estimable');
 assert.equal(craftEstimate({...base,craftsim_scenario:null}).cost.class,'unknown');
 assert.throws(()=>craftEstimate(easy,{episodes:2000,max_steps:500}),/max_steps/);
});

test('Chaos only from exact dated quotes; quote-request rows get craft_estimate',()=>{
 const freshDate=new Date().toISOString();
 const quotes={'Orb of Alchemy':{cost_class:'exact',chaos:0.5,date:freshDate,source:'local snapshot',confidence:'high'}};
 const prices={quote:c=>quotes[c.name]??{cost_class:'unknown',chaos:null},inconsistent_categories:new Set()};
 const a=craftEstimate(easy,{...opts,prices});
 const want=a.cost.per_success_with_bench['Chaos Orb']+0.5*a.cost.per_success_with_bench['Orb of Alchemy'];
 assert.equal(a.cost.chaos.chaos,Math.round(want*100)/100);assert.deepEqual(a.cost.chaos.dates,[freshDate]);
 delete quotes['Orb of Alchemy'];
 const b=craftEstimate(easy,{...opts,prices});assert.equal(b.cost.chaos.chaos,null);assert.deepEqual(b.cost.chaos.missing,['Orb of Alchemy']);
 const c=craftEstimate(easy,{...opts,prices:{...prices,inconsistent_categories:new Set(['Currency'])}});assert.equal(c.cost.chaos.reason,'inconsistent_currency_conversion');
 const doc={schema:'poe-quote-requests/1',requests:[{id:'item:Helmet',kind:'rare',acquisition:easy},{id:'gem:x',kind:'gem'},{id:'item:Ring',kind:'rare',acquisition:{...base,craftsim_scenario:null}}]};
 const out=attachCraftEstimates(doc,{...opts,limit:1});
 assert.equal(out.requests[0].craft_estimate.cost.class,'estimated');assert.equal(out.requests[1].craft_estimate,undefined);
 assert.equal(out.requests[2].craft_estimate.status,'not_estimable');assert.equal(doc.requests[0].craft_estimate,undefined);
});

test('policy comparison adds essence routes on identical settings and names no best without Chaos prices',async()=>{
 const {rareAcquisition}=await import('../scripts/design-acquisition.mjs');const {essencePolicies,compareCraftPolicies}=await import('../scripts/craft-estimate.mjs');
 const a=rareAcquisition(['Rarity: RARE','T','Hubris Circlet','Item Level: 84','Implicits: 0','+107 to maximum Life','+39% to Fire Resistance'].join('\n'),{slot:'Helmet'});
 const {fossilPolicies}=await import('../scripts/craft-estimate.mjs');assert(fossilPolicies(a,{limit:3}).every(x=>x.fossil));
 const ess=essencePolicies(a);assert(ess.some(e=>e.guarantees==='FireResistance'));
 const c=compareCraftPolicies(a,{episodes:5,max_steps:10,essences:1});
 // 3 legacy routes; after the craft-lab v2 routes are wired in (phase 2) more routes and an omitted list follow.
 assert(c.routes.length>=3);
 if('omitted' in c){assert(c.routes.some(r=>r.family==='harvest_reforge')&&c.routes.some(r=>r.family==='fossil_pair'));assert(c.omitted.some(o=>o.family==='harvest_remove_add'));}assert(c.routes.some(r=>r.policy==='fossil:Pristine Fossil'));assert(c.routes.every(r=>r.estimate.seed===1&&r.estimate.episodes===5));
 assert.equal(c.best,null);assert(c.routes.every(r=>['estimated','unknown','not_estimable'].includes(r.status)));
});

test('craft-lab v2 routes (harvest, fossil pairs) run through craftEstimate as custom policies and stay estimated/unknown',async()=>{
 const {craftRoutes}=await import('../experiments/craft-lab/v2/routes.mjs');
 const {rareAcquisition}=await import('../scripts/design-acquisition.mjs');
 const a=rareAcquisition(['Rarity: RARE','T','Hubris Circlet','Item Level: 84','Implicits: 0','+107 to maximum Life','+39% to Fire Resistance'].join('\n'),{slot:'Helmet'});
 const out=craftRoutes(loadCatalog(),a.craftsim_scenario,{harvest_tags:1,augments:1,fossil_pairs:1});
 const picked=['harvest_reforge','harvest_augment','fossil_pair'].map(f=>out.routes.find(r=>r.family===f));
 assert(picked.every(Boolean));
 for(const r of picked){
  const e=craftEstimate(a,{episodes:3,seed:1,max_steps:12,policy:r.policy});
  assert.equal(e.policy,'custom');assert(['estimated','unknown'].includes(e.status));assert(['estimated','unknown'].includes(e.cost.class));
  assert.deepEqual(e.never,['exact','within_budget']);assert.equal(e.simulation.outcomes.action_rejected,0,r.id);
 }
});

test('bench finish is simulated once; stale Currency cannot become an estimate in Chaos',()=>{
 const cat=loadCatalog();
 const recipe=[...cat.recipes.values()].find(r=>r.item_classes.includes('Helmet')&&cat.mods.get(r.actions?.add_explicit_mod)?.stats.some(s=>s.id==='additional_strength'));
 assert(recipe,'pinned Helmet Strength bench recipe');
 const acquisition={...easy,operations:[...easy.operations,{op:'bench_craft',mod:recipe.actions.add_explicit_mod}],craftsim_scenario:{...easy.craftsim_scenario,target:{all:[{rarity:'rare'}]}}};
 const prices={quote:()=>({cost_class:'exact',chaos:1,date:new Date().toISOString(),source:'SYNTHETIC'}),inconsistent_categories:new Set()};
 const result=craftEstimate(acquisition,{episodes:5,max_steps:30,seed:11,prices});
 assert(result.success_rate>0,JSON.stringify(result.simulation));assert(result.rules.some(r=>r.id==='bench.fixed_mod'));
 assert.deepEqual(result.cost.bench,{});assert.equal(result.coverage.bench,'simulated');
 for(const id of Object.keys(recipe.cost))assert(result.simulation.total_spent[currencyName(cat,id)]>0);
 const stale=craftEstimate(easy,{...opts,prices:{...prices,quote:()=>({cost_class:'exact',chaos:1,date:'2000-01-01',source:'SYNTHETIC'})}});
 assert.equal(stale.cost.chaos.chaos,null);assert(stale.cost.chaos.unavailable.some(c=>c.reason==='currency_quote_date_unconfirmed'));
});
