import test from 'node:test';
import assert from 'node:assert/strict';
import {MARKET_CONFIRMED,confirmMarketReference,marketComponent,deliveredExtras,marketReferenceFor} from '../scripts/price-market-confirm.mjs';
import {quoteKit} from '../scripts/price-ledger.mjs';

// SYNTHETIC snapshot reference; values are fixtures, not market data.
const now=Date.parse('2026-12-09T12:00:00Z');
const ref=(x={})=>({scope:'market_reference',cost_class:'estimated',snapshot_cost_class:'exact',method:'snapshot_exact_variant',chaos:2.5,source:'SYNTHETIC poe.ninja economy Currency snapshot abc',date:'2026-12-08T12:00:00Z',league:'L',platform:'pc',snapshot_id:'abc',category:'Currency',warnings:[],conversion_conflict:false,delivered_extras:[],quantity:1,...x});
const ctx={league:'L',platform:'pc',now};

test('exact fresh unambiguous line of the same market confirms price and availability, total = unit x quantity',()=>{
 const c=confirmMarketReference(ref(),{...ctx,quantity:40});
 assert.equal(c.status,'confirmed');assert.equal(c.quote.cost_class,MARKET_CONFIRMED);assert.equal(c.quote.user_quote,false);
 assert.equal(c.quote.high,100);assert.equal(c.quote.unit_chaos,2.5);assert.deepEqual(c.quote.covers,['price','availability']);
 assert(c.quote.source&&c.quote.date&&c.quote.snapshot_id);
});
test('estimated, stale, future, other market, ambiguous, conversion conflict and delivered extras do not confirm',()=>{
 const cases=[
  [{snapshot_cost_class:'estimated',method:'rule:median_of_name_variants'},'snapshot_not_exact_variant'],
  [{date:'2026-12-01T11:00:00Z'},'snapshot_outside_window'],
  [{date:'2026-12-10T12:00:00Z'},'snapshot_outside_window'],
  [{league:'Standard'},'snapshot_market_mismatch'],
  [{platform:'xbox'},'snapshot_market_mismatch'],
  [{warnings:['variant_selection_required']},'snapshot_variant_ambiguous'],
  [{conversion_conflict:true},'inconsistent_currency_conversion'],
  [{conversion_conflict:null},'inconsistent_currency_conversion'],
  [{delivered_extras:['anoint']},'delivered_operations_not_in_snapshot'],
  [{chaos:null},'snapshot_price_missing']];
 for(const [x,reason] of cases){const c=confirmMarketReference(ref(x),ctx);assert.equal(c.status,'not_confirmed',reason);assert(c.reasons.includes(reason),reason+': '+c.reasons);}
 assert.equal(confirmMarketReference(ref(),{...ctx,conflicts:new Set(['Currency'])}).status,'not_confirmed');
 assert.equal(confirmMarketReference(ref({warnings:['stale_snapshot']}),ctx).status,'confirmed'); // age is judged by the 7-day window
 assert.equal(confirmMarketReference({cost_class:'unknown',reason:'rare'},ctx).status,'not_confirmed');
 assert.equal(confirmMarketReference(ref(),{league:null,platform:'pc',now}).status,'not_confirmed');
});
test('flasks, magic/normal items and tree transformations get their own reason, not "database unavailable"',()=>{
 const flask=marketComponent({id:'item:Flask 1',kind:'item',description:'Rarity: MAGIC\nSeething Divine Life Flask of Staunching\nQuality: 20'});
 assert.equal(flask.component,null);assert.match(flask.reason,/magic item \(Divine Life Flask\).*flask/);
 assert.match(marketComponent({id:'item:Flask 2',kind:'item',description:'Rarity: NORMAL\nQuicksilver Flask'}).reason,/normal item/);
 assert.match(marketComponent({id:'tree-override:1',kind:'tree_transformation',acquisition:{status:'unknown'}}).reason,/^tree_transformation/);
 assert.match(marketComponent({id:'item:Helmet',kind:'item',description:'Rarity: RARE\nX\nHubris Circlet',acquisition:{slot:'Helmet'}}).reason,/^rare/);
 assert.equal(marketComponent({id:'gem-quality:x',kind:'gem_quality',quantity:20}).component.name,"Gemcutter's Prism");
 assert.match(marketReferenceFor({id:'gem:1:1',kind:'gem',description:'Fireball 20/20'},null).reason,/unavailable/);
 assert.deepEqual(deliveredExtras('Rarity: UNIQUE\nX\nY\nImplicits: 1\n{crafted}Allocates Z\nCorrupted').sort(),['anoint','corruption','crafted_mods']);
 assert.deepEqual(deliveredExtras('Rarity: UNIQUE\nTabula Rasa\nSimple Robe\nSockets: W-W-W-W-W-W'),[]);
});
test('ledger: market rows count as confirmed exact, are shown apart from user quotes, and can be opted out',()=>{
 const v=c=>c.repeat(64);
 const manifest={xml_sha256:'t',feasibility:{status:'pass'},limitations:[],components:[
  {id:'gem-quality:P',kind:'gem_quality',identity_schema:'poe-delivered-component/2',variant:v('a'),quantity:40,includes:[]},
  {id:'item:Flask 1',kind:'item',identity_schema:'poe-delivered-component/2',variant:v('b'),quantity:1,description:'Rarity: MAGIC\nQuicksilver Flask',includes:['operations']}]};
 const market=c=>c.kind==='gem_quality'?ref():{cost_class:'unknown',reason:'magic item'};
 const k=quoteKit(manifest,null,{league:'L',platform:'pc',now,market,budgetChaos:500});
 const p=k.components.find(c=>c.id==='gem-quality:P'),f=k.components.find(c=>c.id==='item:Flask 1');
 assert.equal(p.cost_class,MARKET_CONFIRMED);assert.equal(p.quote.high,100);assert.equal(k.exact_chaos.high,100);
 assert.equal(k.exact_breakdown[MARKET_CONFIRMED].high,100);assert.equal(k.exact_breakdown.user_quote.high,0);
 assert.equal(f.cost_class,'unknown');assert(f.reasons.includes('variant_quote_missing'));assert.equal(f.market_snapshot.status,'not_confirmed');
 assert.equal(k.status,'unconfirmed');assert.equal(k.market_snapshot_confirmation.confirmed,1);
 const only={...manifest,components:[manifest.components[0]]};
 assert.equal(quoteKit(only,null,{league:'L',platform:'pc',now,market,budgetChaos:500}).status,'within_budget');
 assert.equal(quoteKit(only,null,{league:'L',platform:'pc',now,market,budgetChaos:50}).status,'over_budget');
 assert.equal(quoteKit(only,null,{league:'L',platform:'pc',now,market:false,budgetChaos:500}).status,'unconfirmed');
 const optOut=quoteKit(only,null,{league:'L',platform:'pc',now,market,budgetChaos:500,request:{acquisition:{market_snapshot_confirmation:false}}});
 assert.equal(optOut.status,'unconfirmed');assert.equal(optOut.market_snapshot_confirmation.reason,'request_opt_out');
 assert.equal(quoteKit(only,null,{league:'Other',platform:'pc',now,market,budgetChaos:500}).status,'unconfirmed');
});
