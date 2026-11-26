import test from 'node:test';
import assert from 'node:assert/strict';
import {vendorGemRoute,quoteKit} from '../scripts/price-ledger.mjs';
import {quoteRequests,marketReferences} from '../scripts/price-finalize.mjs';

// Minimal PoB gem table fixture keyed by skill_id (grantedEffectId), same shape as pobGems().
const table=new Map([
 ['SupportAdded',{name:'Added Fire Damage Support',naturalMaxLevel:20,variantId:'SupportAdded',tags:{}}],
 ['Fireball',{name:'Fireball',naturalMaxLevel:20,variantId:'Fireball',tags:{}}],
 ['FireballAltX',{name:'Fireball of Radiation',naturalMaxLevel:20,variantId:'FireballAltX',tags:{}}],
 ['VaalFireball',{name:'Vaal Fireball',naturalMaxLevel:20,variantId:'VaalFireball',vaalGem:true,tags:{}}],
 ['SupportEmpower',{name:'Empower',naturalMaxLevel:3,variantId:'SupportEmpower',tags:{low_max_level:true,exceptional:true}}],
 ['SupportAwk',{name:'Awakened Added Fire Damage',naturalMaxLevel:5,variantId:'SupportAwk',tags:{awakened:true}}]]);
const gem=(skill_id,name,level,quality)=>({skill_id,name,level,quality});

test('plain gem gets the vendor route; exceptions need a normal quote',()=>{
 assert.equal(vendorGemRoute(gem('SupportAdded','Added Fire Damage',20,0),table).route,'vendor_level_1');
 const r=vendorGemRoute(gem('Fireball','Fireball',20,20),table);
 assert.deepEqual([r.route,r.confirmed_by_rule],['vendor_level_1',true]);assert.match(r.source,/26\.11\.2026/);
 for(const g of [gem('SupportAwk','Awakened Added Fire Damage',5,0),gem('SupportEmpower','Empower',3,0),gem('FireballAltX','Fireball of Radiation',20,0),
  gem('VaalFireball','Vaal Fireball',20,0),gem('Fireball','Fireball',21,23),gem('Fireball','Fireball',20,23),gem('Unknown','X',1,0)])assert.equal(vendorGemRoute(g,table),null,g.name);
});

function ledger(manifest,data=null){return quoteKit({xml_sha256:'t',feasibility:{status:'pass'},limitations:[],...manifest},data,{league:'L',platform:'pc'});}
const v=c=>c.repeat(64);

test('vendor gem is not an unknown request; exceptional gems and quality stay quote requests',()=>{
 const acquisition=vendorGemRoute(gem('SupportAdded','x',20,0),table);
 const manifest={components:[
  {id:'gem:1:1',kind:'gem',variant:v('a'),quantity:1,description:'Added Fire Damage 20/0',includes:[],acquisition},
  {id:'gem:1:2',kind:'gem',variant:v('b'),quantity:1,description:'Awakened Added Fire Damage 5/0',includes:[]},
  {id:'gem-quality:Gemcutter\'s Prism',kind:'gem_quality',variant:v('c'),quantity:20,description:"Gemcutter's Prism x20 (gem quality)",includes:[]}]};
 const l=ledger(manifest);
 const vendor=l.components.find(c=>c.id==='gem:1:1');
 assert.deepEqual([vendor.cost_class,vendor.reasons],['rule_confirmed',[]]);assert.equal(vendor.quote,null);
 assert.equal(l.exact_chaos.high,0);assert.notEqual(l.status,'priced');
 const req=quoteRequests([{index:1,ledger:l}]).requests.map(r=>r.id);
 assert(!req.includes('gem:1:1'));assert(req.includes('gem:1:2'));assert(req.some(id=>id.startsWith('gem-quality:')));
 // a vendor-only kit has no unknown request and is not blocked by the gem itself
 const only=ledger({components:[manifest.components[0]]});
 assert.deepEqual(only.unknown,[]);assert.equal(only.status,'priced');
});

test('quality requirement is a Gemcutter\'s Prism reference with count; unknown stays unknown',()=>{
 const doc={schema:'x',requests:[{id:'gem-quality:Gemcutter\'s Prism',variant:v('c'),kind:'gem_quality',quantity:20,description:'Gemcutter\'s Prism x20 (gem quality)',includes:[]}]};
 const none=marketReferences(doc,{withContext:fn=>fn(null)});
 assert.equal(none.requests[0].market_reference.cost_class,'unknown');
 assert.equal(none.requests[0].quantity,20);
});
