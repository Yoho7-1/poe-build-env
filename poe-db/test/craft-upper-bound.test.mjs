import test from 'node:test';
import assert from 'node:assert/strict';
import {CRAFT_CONFIRMED,craftUpperBound,DEFAULT_K} from '../scripts/rare-craft-price.mjs';
import {quoteKit} from '../scripts/price-ledger.mjs';

// SYNTHETIC craft estimate shaped like rareCraftPrice output; values are fixtures, not model results.
const now=Date.parse('2026-12-09T12:00:00Z'),fresh='2026-12-08T12:00:00Z';
const price=(x={},t={})=>({status:'estimated',best_route:'alch_chaos',price_dates:[fresh],base_component:{status:'estimated',date:fresh,source:'SYNTHETIC BaseType'},total:{low:10,mean:20,high:40,complete:true,base_included:true,lower_bound_only_for:[],...t},...x});
const acq={schema:'poe-rare-acquisition/1',structural:{status:'pass'}};

test('complete craft estimate confirms the upper bound; mode and k provenance are visible',()=>{
 const craft=craftUpperBound(price(),{acquisition:acq,mode:'craft',now});
 assert.equal(craft.status,'confirmed');assert.equal(craft.quote.cost_class,CRAFT_CONFIRMED);assert.equal(craft.quote.high,40);assert.equal(craft.quote.k_status,'not_used');assert.equal(craft.quote.user_quote,false);
 const buy=craftUpperBound(price(),{acquisition:acq,mode:'buy',now});assert.equal(buy.quote.high,40*DEFAULT_K.high);assert.equal(buy.quote.k_status,'assumed');
 const unknownMode=craftUpperBound(price(),{acquisition:acq,mode:null,now,quantity:2});assert.equal(unknownMode.quote.high,2*Math.max(40,40*DEFAULT_K.high));
});
test('incomplete, unpriced, stale, base-less or structurally unknown estimates stay unconfirmed',()=>{
 const cases=[
  [price({status:'unknown',reason:'currency_price_unknown',total:undefined}),acq,'craft_currency_price_unknown'],
  [price({status:'not_estimable',reason:'implicit_outside_route',total:undefined}),acq,'craft_implicit_outside_route'],
  [price({},{complete:false,lower_bound_only_for:['anoint']}),acq,'craft_lower_bound_only:anoint'],
  [price({},{base_included:false}),acq,'craft_base_not_included'],
  [price({price_dates:['2026-11-20T00:00:00Z']}),acq,'craft_prices_outside_window'],
  [price(),{...acq,structural:{status:'unknown'}},'craft_structure_unknown'],
  [null,acq,'craft_price_missing']];
 for(const [p,a,reason] of cases){const u=craftUpperBound(p,{acquisition:a,now});assert.equal(u.status,'not_confirmed',reason);assert(u.reasons.includes(reason),reason+': '+u.reasons);}
});
test('ledger counts craft upper bounds as confirmed cost, flags the relaxed gate, and can be opted out',()=>{
 const v=c=>c.repeat(64);
 const manifest={xml_sha256:'t',feasibility:{status:'pass'},limitations:[],components:[{id:'item:Helmet',kind:'item',identity_schema:'poe-delivered-component/2',variant:v('a'),quantity:1,description:'Rarity: RARE\nX\nHubris Circlet',includes:['operations'],acquisition:acq}]};
 const craft=()=>({price:price(),snapshot:'SYNTHETIC'}),opts={league:'L',platform:'pc',now,market:false,craft,budgetChaos:100,request:{acquisition_mode:'craft'}};
 const k=quoteKit(manifest,null,opts);
 assert.equal(k.components[0].cost_class,CRAFT_CONFIRMED);assert.equal(k.status,'within_budget');assert.equal(k.exact_chaos.high,40);
 assert.equal(k.exact_breakdown[CRAFT_CONFIRMED].high,40);assert.equal(k.budget_basis.relies_on_craft_estimates,true);assert.equal(k.craft_upper_bound_confirmation.confirmed,1);
 {const o=quoteKit(manifest,null,{...opts,budgetChaos:30});assert.equal(o.status,'unconfirmed');assert.equal(o.status_reason,'craft_upper_bound_exceeds_budget');}
 assert.equal(quoteKit(manifest,null,{...opts,request:{acquisition_mode:'craft',acquisition:{craft_upper_bound_confirmation:false}}}).status,'unconfirmed');
 const bad=quoteKit(manifest,null,{...opts,craft:()=>({price:price({},{complete:false,lower_bound_only_for:['anoint']})})});
 assert.equal(bad.status,'unconfirmed');assert.deepEqual(bad.components[0].craft_upper_bound.reasons,['craft_lower_bound_only:anoint']);
 const fail={...manifest,components:[{...manifest.components[0],acquisition:{...acq,structural:{status:'fail'}}}]};
 assert.equal(quoteKit(fail,null,opts).components[0].cost_class,'unknown');
});
test('rare rows reach the craft class even when market refs are on; flasks are priced as a craft with their own gaps',async()=>{
 const {magicCraftPrice}=await import('../scripts/rare-craft-price.mjs');
 const {magicAcquisition}=await import('../scripts/design-acquisition.mjs');
 const v=c=>c.repeat(64);
 const rare={id:'item:Helmet',kind:'item',identity_schema:'poe-delivered-component/2',variant:v('a'),quantity:1,description:'Rarity: RARE\nX\nHubris Circlet',includes:['operations'],acquisition:acq};
 const manifest={xml_sha256:'t',feasibility:{status:'pass'},limitations:[],components:[rare]};
 const k=quoteKit(manifest,null,{league:'L',platform:'pc',now,market:()=>({cost_class:'unknown',reason:'rare'}),craft:()=>({price:price(),snapshot:'S'}),budgetChaos:100,request:{acquisition_mode:'craft'}});
 assert.equal(k.components[0].cost_class,CRAFT_CONFIRMED);
 // Flask: enchant and quality are not in craft-lab rules; a base missing from the feed stays unknown.
 const text='Rarity: MAGIC\nQuicksilver Flask\nQuality: 20\nLevelReq: 4\nImplicits: 1\n{crafted}Used when Charges reach full';
 const a=magicAcquisition(text,{slot:'item:Flask 2'});assert.equal(a.structural.status,'pass');
 const p=magicCraftPrice(a,{prices:{base:()=>({base_price_chaos:null}),baseLevels:()=>[],now,key:'S'}});
 assert.equal(p.status,'estimated');assert.equal(p.total.complete,false);assert.deepEqual(p.total.lower_bound_only_for.sort(),['base','enchant','quality']);
 assert.equal(craftUpperBound(p,{acquisition:a,now}).status,'not_confirmed');
 const normal=magicAcquisition('Rarity: NORMAL\nDivine Life Flask\nItem Level: 64\nQuality: 0\nLevelReq: 60\nImplicits: 0',{slot:'item:Flask 1'});
 const fresh2='2026-12-08T12:00:00Z',np=magicCraftPrice(normal,{prices:{base:()=>({base_price_chaos:1,date:fresh2,source:'SYNTHETIC'}),baseLevels:()=>[1],now,key:'S'}});
 assert.equal(np.total.complete,true);assert.equal(np.total.high,1);assert.equal(craftUpperBound(np,{acquisition:normal,now,mode:'craft'}).quote.high,1);
});
