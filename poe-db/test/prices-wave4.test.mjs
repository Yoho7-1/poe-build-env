// Package M (wave 4): ledger market context fallback, flask craft price, Tattoo/Runegraft market component,
// guard for implausible craft upper bounds. All values are SYNTHETIC fixtures, not market or model results.
import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteKit,upperBoundGuard,guardCeiling,UPPER_BOUND_GUARD} from '../scripts/price-ledger.mjs';
import {MARKET_CONFIRMED,marketComponent} from '../scripts/price-market-confirm.mjs';
import {CRAFT_CONFIRMED,craftUpperBound} from '../scripts/rare-craft-price.mjs';
import {flaskCraftPrice,flaskEnchantRecipe,FLASK_RULES,QUALITY_CURRENCY} from '../scripts/flask-craft-price.mjs';
import {KIND_CATEGORIES,COMPONENT_KINDS} from '../scripts/prices-model.mjs';
import {economyCategories,overviewUrls} from '../scripts/price-refresh.mjs';

const now=Date.parse('2026-12-09T12:00:00Z'),fresh='2026-12-08T12:00:00Z',v=c=>c.repeat(64);
const ref=(x={})=>({scope:'market_reference',cost_class:'estimated',snapshot_cost_class:'exact',method:'snapshot_exact_variant',chaos:2.5,source:'SYNTHETIC',date:fresh,league:'L',platform:'pc',snapshot_id:'abc',category:'Currency',warnings:[],conversion_conflict:false,delivered_extras:[],quantity:1,...x});
const gemQuality={id:'gem-quality:P',kind:'gem_quality',identity_schema:'poe-delivered-component/2',variant:v('a'),quantity:4,includes:[]};
const kit=components=>({xml_sha256:'t',feasibility:{status:'pass'},limitations:[],components});

test('ledger uses the local market context when request and CLI leave league/platform null',()=>{
 const local={league:'L',platform:'pc'},market=()=>ref();
 const k=quoteKit(kit([gemQuality]),null,{now,market,craft:false,localContext:local});
 assert.equal(k.components[0].cost_class,MARKET_CONFIRMED);assert.equal(k.market_snapshot_confirmation.enabled,true);
 assert.equal(k.league,null);assert.equal(k.platform,null); // unknown preference stays null
 assert.deepEqual([k.pricing_context.league,k.pricing_context.platform,k.pricing_context.source],['L','pc','provided']);
 // Fallback disabled: the old behaviour (no context, nothing confirmed).
 const off=quoteKit(kit([gemQuality]),null,{now,market,craft:false,localContext:false});
 assert.equal(off.components[0].cost_class,'unknown');assert.equal(off.market_snapshot_confirmation.reason,'market_context_or_components_missing');
 // An explicit half is never overridden by a different local default.
 const clash=quoteKit(kit([gemQuality]),null,{now,market,craft:false,league:'Other',localContext:local});
 assert.equal(clash.components[0].cost_class,'unknown');
 // User quotes still require an explicit context: the fallback is not used for them.
 assert.equal(off.pricing_context.source,null);
});

test('Tattoo and Runegraft rows are named market components; other transformations keep a reason',()=>{
 assert.deepEqual(marketComponent({kind:'tree_transformation',description:'Tattoo of the Kitava Warrior',acquisition:{status:'unknown'}}).component,{kind:'tree_transformation',name:'Tattoo of the Kitava Warrior'});
 assert.equal(marketComponent({kind:'tree_transformation',description:'Runegraft of the Warp'}).component.name,'Runegraft of the Warp');
 assert.match(marketComponent({kind:'tree_transformation',description:'Glorious Vanity'}).reason,/not a Tattoo or Runegraft/);
 assert.deepEqual(KIND_CATEGORIES.tree_transformation,['Tattoo','Runegraft']);assert(COMPONENT_KINDS.includes('tree_transformation'));
 assert(economyCategories.includes('Tattoo')&&economyCategories.includes('Runegraft'));
 assert.match(overviewUrls('Tattoo')[0],/exchange\/current\/overview\?league=Covens&type=Tattoo$/);
 const t={id:'tree-override:1',kind:'tree_transformation',identity_schema:'poe-delivered-component/2',variant:v('c'),quantity:1,description:'Tattoo of the Kitava Warrior',includes:['application'],acquisition:{status:'unknown'}};
 const k=quoteKit(kit([t]),null,{league:'L',platform:'pc',now,craft:false,market:()=>ref({category:'Tattoo',chaos:3})});
 assert.equal(k.components[0].cost_class,MARKET_CONFIRMED);assert.equal(k.exact_chaos.high,3);
});

// Synthetic price adapter: exact fresh Currency lines.
const prices={now,key:'C+B',quote:({name})=>({cost_class:'exact',chaos:{[QUALITY_CURRENCY]:0.5,'Instilling Orb':0.1,'Orb of Alteration':0.2,'Mirror of Kalandra':1000}[name]??null,date:fresh,warnings:[]})};
const flask=(ops,x={})=>({schema:'poe-rare-acquisition/1',slot:'item:Flask 1',base:'Quicksilver Flask',complete:true,reasons:[],structural:{status:'pass'},operations:[{op:'base',base:'Quicksilver Flask',item_class:'UtilityFlask',item_level_min:1},...ops],...x});
const noRoute=()=>({status:'estimated',best_route:'none (normal base)',spend_per_success:{p10:0,renewal_mean:0,p90:0},price_dates:[]});

test('flask craft price: NPC base + bauble per quality point + exact bench enchant, confirmed as an upper bound',()=>{
 const r=flaskEnchantRecipe('{crafted}Used when Charges reach full','UtilityFlask');
 assert.deepEqual(r.cost,{'Instilling Orb':5,[QUALITY_CURRENCY]:5});
 const p=flaskCraftPrice(flask([{op:'enchant',text:'Used when Charges reach full'},{op:'quality',value:20}]),{prices,magicPrice:noRoute});
 // 20 baubles (10) + enchant 5 instilling (0.5) + 5 baubles (2.5) + base bound 1 chaos.
 assert.equal(p.status,'estimated');assert.equal(p.total.high,14);assert.equal(p.total.complete,true);assert.equal(p.total.base_included,true);
 assert.equal(p.base_component.date,fresh);
 const u=craftUpperBound(p,{acquisition:flask([]),mode:'craft',now});
 assert.equal(u.status,'confirmed');assert.equal(u.quote.cost_class,CRAFT_CONFIRMED);assert.equal(u.quote.high,14);
 // Alteration route spend is added at p90.
 const route=()=>({status:'estimated',best_route:'transmute_alteration',spend_per_success:{p10:1,renewal_mean:3,p90:6},price_dates:[fresh]});
 assert.equal(flaskCraftPrice(flask([{op:'natural_affix',mod:'X',tier:1}]),{prices,magicPrice:route}).total.high,7);
});

test('flask craft price keeps unknown with a reason outside the modelled finish',()=>{
 const reason=(ops,x)=>{const p=flaskCraftPrice(flask(ops,x),{prices,magicPrice:noRoute});return p.reason;};
 assert.equal(reason([{op:'quality',value:23}]),'quality_above_currency_cap');
 assert.equal(reason([{op:'enchant',text:'Used when you Dance'}]),'enchant_not_a_bench_recipe');
 assert.equal(reason([{op:'anoint',text:'Allocates X'}]),'anoint_on_flask');
 assert.equal(flaskCraftPrice(flask([],{operations:[{op:'base',base:'Quicksilver Flask',item_class:'UtilityFlask',item_level_min:FLASK_RULES.npc_item_level_max.value+1}]}),{prices,magicPrice:noRoute}).reason,'flask_base_item_level_above_npc_assumption');
 assert.equal(flaskCraftPrice(flask([],{complete:false,reasons:['unmatched_explicit_lines']}),{prices,magicPrice:noRoute}).status,'not_estimable');
 assert.equal(flaskCraftPrice({...flask([]),operations:[{op:'base',base:'Rosethorn Tincture',item_class:'Tincture'}]},{prices}),null);
 const failed=flaskCraftPrice(flask([{op:'natural_affix',mod:'X',tier:1}]),{prices,magicPrice:()=>({status:'unknown',reason:'no_success_in_episodes'})});
 assert.equal(failed.status,'unknown');assert.equal(failed.reason,'no_success_in_episodes');
 assert.equal(flaskCraftPrice(flask([{op:'quality',value:5}]),{prices:null,magicPrice:noRoute}).status,'unknown');
});

test('guard flags implausible craft upper bounds instead of counting or clipping them',()=>{
 const ceiling=guardCeiling(prices);assert.equal(ceiling.chaos,1000);assert.equal(ceiling.basis,UPPER_BOUND_GUARD.ceiling);
 assert.equal(guardCeiling(null).chaos,UPPER_BOUND_GUARD.fallback_chaos);
 assert.equal(upperBoundGuard({high:999,quantity:1},ceiling).status,'pass');
 const g=upperBoundGuard({high:3.2e11,quantity:1},ceiling);assert.equal(g.status,'flagged');assert.equal(g.reason,'implausible_upper_bound_above_mirror_price');
 assert.equal(upperBoundGuard({high:1500,quantity:2},ceiling).status,'pass'); // per unit
 const acq={schema:'poe-rare-acquisition/1',structural:{status:'pass'}};
 const row=high=>({id:'item:Body Armour',kind:'item',identity_schema:'poe-delivered-component/2',variant:v('d'),quantity:1,description:'Rarity: RARE\nX\nY',includes:['operations'],acquisition:acq});
 const price=high=>({status:'estimated',best_route:'essence',price_dates:[fresh],base_component:{status:'estimated',date:fresh},total:{low:1,mean:high/2,high,complete:true,base_included:true,lower_bound_only_for:[]}});
 const k=quoteKit(kit([row()]),null,{league:'L',platform:'pc',now,market:false,craft:()=>({price:price(3.2e11)}),request:{acquisition_mode:'craft'}});
 const c=k.components[0];
 assert.equal(c.cost_class,'unknown');assert.equal(c.craft_upper_bound.guard.status,'flagged');assert.equal(c.craft_upper_bound.flagged_quote.high,3.2e11);
 assert.equal(k.exact_chaos.high,0);assert.equal(k.craft_upper_bound_confirmation.implausible_flagged.length,1);
 assert.equal(quoteKit(kit([row()]),null,{league:'L',platform:'pc',now,market:false,craft:()=>({price:price(40)}),request:{acquisition_mode:'craft'}}).components[0].cost_class,CRAFT_CONFIRMED);
});
