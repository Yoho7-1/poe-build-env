// Package N (wave 4): eldritch implicit route, essence target tiers, ambiguous bases, route_not_estimable label.
import test from 'node:test';
import assert from 'node:assert/strict';
import {rareAcquisition} from '../scripts/design-acquisition.mjs';
import {rareCraftPrice,eldritchImplicitPrice} from '../scripts/rare-craft-price.mjs';
import {essencePolicies,resolvedScenario,craftEstimate} from '../scripts/craft-estimate.mjs';

const text=(...lines)=>['Rarity: RARE','Test Rare','Hubris Circlet','Item Level: 84','Quality: 0','Implicits: 0',...lines].join('\n');
const acq=rareAcquisition(text('+107 to maximum Life','+39% to Fire Resistance'),{slot:'Helmet'});
const now=Date.parse('2026-12-09T12:00:00Z'),fresh='2026-12-08T12:00:00Z';
const prices={now,key:'fixture',quote:c=>/Eldritch/.test(c.name)?{cost_class:'exact',chaos:0.5,date:fresh,source:'fixture Currency'}:{cost_class:'unknown'},
 base:()=>({base_price_chaos:3,date:fresh,source:'fixture BaseType'})};
const episodes=wins=>Array.from({length:wins*5},(_,i)=>i%5===4?{outcome:'success',spent:{'Chaos Orb':3}}:{outcome:'step_limit',spent:{'Chaos Orb':5}});
const route=(wins,status=wins?'estimated':'unknown')=>({policy:'alch_chaos',family:null,status,success_rate:wins/5,low_sample:false,
 estimate:{episodes:wins*5,simulation:{outcomes:{success:wins},episode_spend:episodes(wins)},cost:wins?{per_success_with_bench:{'Chaos Orb':23},chaos:{chaos:23,basis:[],dates:[fresh]}}:{class:'unknown'}}});
const compare=routes=>()=>({routes,omitted:[]});
const withImplicit=(mod,source='eldritch_exarch')=>({...acq,operations:[...acq.operations,{op:'implicit',mod,source}]});

test('eldritch implicit tier 1-4 is priced by its Ember/Ichor route and added to the total',()=>{
 const a=withImplicit('IncreasedCastSpeedEldritchImplicit1');
 const e=eldritchImplicitPrice(a,{prices,episodes:40,max_steps:50});
 assert.equal(e.status,'estimated');assert.equal(e.sides[0].currency,'Lesser Eldritch Ember');assert.equal(e.sides[0].side,'exarch');
 assert.ok(e.sides[0].successes>=5);assert.ok(e.total.high>=e.total.mean&&e.total.mean>0);
 const p=rareCraftPrice(a,{prices,compare:compare([route(8)])});
 assert.equal(p.status,'estimated');assert.equal(p.eldritch_component.status,'estimated');
 assert.equal(p.total.high,Math.round((p.spend_per_success.p90+3+e.total.high)*100)/100);
 assert.deepEqual(p.total.eldritch_included,e.total);assert.ok(p.price_dates.includes(fresh));assert.equal(p.total.complete,true);
 assert.match(p.coverage.implicits,/eldritch/);
});

test('eldritch tier 5-6 (Orb of Conflict) and unpriced currency stay implicit_outside_route without simulating the explicit route',()=>{
 const never=()=>{throw Error('must not simulate the explicit route');};
 const p=rareCraftPrice(withImplicit('PhysicalDamageTakenAsLightningUberEldritchImplicit5','eldritch_eater'),{prices,compare:never});
 assert.equal(p.reason,'implicit_outside_route');assert.match(p.reasons[0],/^eldritch_tier_needs_conflict/);
 const q=rareCraftPrice(withImplicit('IncreasedCastSpeedEldritchImplicit1'),{prices:{...prices,quote:()=>({cost_class:'unknown'})},compare:never});
 assert.equal(q.reason,'implicit_outside_route');assert.match(q.reasons[0],/^currency_price_unknown:Lesser Eldritch Ember/);
});

test('routes that could not run are route_not_estimable, not zero successes',()=>{
 const p=rareCraftPrice(acq,{prices,compare:compare([route(0,'not_estimable')])});
 assert.equal(p.reason,'route_not_estimable');
 assert.equal(rareCraftPrice(acq,{prices,compare:compare([route(0)])}).reason,'no_success_in_episodes');
});

test('essence routes guarantee only mods that meet the target tier, hardest type first',()=>{
 // Ring life T1: no essence gives flat life on rings; Strength T1 on rings is met by Deafening Essence of Rage (51-58).
 const ring=rareAcquisition(['Rarity: RARE','Test Ring','Coral Ring','Item Level: 84','Implicits: 0','+52 to Strength','+40% to Fire Resistance'].join('\n'),{slot:'Ring 1'});
 const pols=essencePolicies(ring,{limit:3});
 assert.ok(pols.some(p=>p.essence==='Deafening Essence of Rage'&&p.guarantees==='Strength'));
 for(let i=1;i<pols.length;i++)assert.ok(pols[i-1].target_share<=pols[i].target_share);
 const est=craftEstimate(ring,{episodes:2,max_steps:2,policy:pols.find(p=>p.guarantees==='Strength').rules});
 assert.ok(est.rules.some(r=>r.id==='tier.essence_equivalent'));
});

test('ambiguous base names resolve by base implicits',()=>{
 const sc={item:{base:'Spike-Point Arrow Quiver',item_level:84,rarity:'normal'},target:{all:[{min_tier:[{type:'IncreasedLife',tier:3}]}]}};
 const ops=mod=>[{op:'base',base:'Spike-Point Arrow Quiver',item_class:'Quiver'},{op:'implicit',mod,source:'base'}];
 assert.equal(resolvedScenario({craftsim_scenario:sc,operations:ops('CriticalStrikeChanceImplicitQuiver13')}).item.base,'Metadata/Items/Quivers/Quiver13');
 assert.equal(resolvedScenario({craftsim_scenario:sc,operations:ops('CriticalStrikeChanceImplicitQuiver8New')}).item.base,'Metadata/Items/Quivers/QuiverNew8');
 assert.throws(()=>resolvedScenario({craftsim_scenario:sc,operations:ops('Nope')}),/implicits do not pick one id/);
 assert.equal(resolvedScenario({craftsim_scenario:{...sc,item:{...sc.item,base:'Hubris Circlet'}},operations:[]}).item.base,'Hubris Circlet');
});

test('targets move from the delivered item-level ladder to the item-level-100 ladder of min_tier',async()=>{
 const {targetScale}=await import('../scripts/craft-estimate.mjs');
 const {meets,createSession}=await import('../experiments/craft-lab/v2/session.mjs');
 const {loadCatalog}=await import('../experiments/craft-lab/v2/catalog.mjs');
 const low=rareAcquisition(['Rarity: RARE','Low Rare','Hubris Circlet','Item Level: 70','Implicits: 0','+75 to maximum Life','+30% to Fire Resistance'].join('\n'),{slot:'Helmet'});
 const moved=targetScale(low),life=moved.find(m=>m.type==='FireResistance');
 assert.ok(life&&life.tier_ilvl100>life.tier_base_ilvl,'fire resistance tier at ilvl 70 sits lower on the 100 ladder');assert.ok(!moved.some(m=>m.type==='IncreasedLife'),'helmet life ladder is complete by ilvl 70');
 const sc=resolvedScenario(low),entry=sc.target.all.find(e=>e.min_tier[0].type==='FireResistance');
 assert.equal(entry.min_tier[0].tier,life.tier_ilvl100);
 // The delivered mod itself satisfies the moved target, not the raw one.
 const cat=loadCatalog(),s=createSession(cat,{item:sc.item,seed:1});
 s.item.rarity='rare';s.item.mods=[{id:life.mod,values:cat.mods.get(life.mod).stats.map(x=>x.min),kind:'natural',fractured:false}];
 assert.equal(meets(cat,s,{min_tier:[{type:'FireResistance',tier:life.tier_ilvl100}]}),true);
 assert.equal(meets(cat,s,{min_tier:[{type:'FireResistance',tier:life.tier_base_ilvl}]}),false);
 assert.deepEqual(targetScale(acq),targetScale(acq));
});

test('escalate (opt-in) re-runs only a low_sample rare at the step limit',async()=>{
 const {craftPricingOptions}=await import('../scripts/rare-craft-price.mjs');
 assert.equal(craftPricingOptions({}).escalate,false);assert.equal(craftPricingOptions({craft_pricing:{escalate:true}}).escalate,true);
 assert.throws(()=>craftPricingOptions({craft_pricing:{escalate:'yes'}}));
 const calls=[],cmp=(a,o)=>{calls.push(o.episodes);return {routes:[route(o.episodes>=400?8:2)],omitted:[]};};
 const p=rareCraftPrice(acq,{prices,compare:cmp,escalate:true});
 assert.deepEqual(calls,[40,400]);assert.equal(p.status,'estimated');assert.deepEqual(p.escalation,{from_episodes:40,to_episodes:400,first_reason:'low_sample'});
 calls.length=0;const q=rareCraftPrice(acq,{prices,compare:cmp});
 assert.deepEqual(calls,[40]);assert.equal(q.reason,'low_sample');
 calls.length=0;rareCraftPrice(acq,{prices,compare:compare([route(0)]),escalate:true});
});
