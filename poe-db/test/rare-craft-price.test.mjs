import test from 'node:test';
import assert from 'node:assert/strict';
import {rareAcquisition} from '../scripts/design-acquisition.mjs';
import {craftPricingOptions,craftPricingRequested,spendPerSuccess,rareCraftPrice,modeIntervals,priceCraftRequests,clearCraftPriceCache,craftBudget,calibrateK,DEFAULT_K} from '../scripts/rare-craft-price.mjs';
import {importLocalQuotes} from '../scripts/price-ledger.mjs';

const text=(...lines)=>['Rarity: RARE','Test Rare','Hubris Circlet','Item Level: 84','Quality: 0','Implicits: 0',...lines].join('\n');
const acq=rareAcquisition(text('+107 to maximum Life','+39% to Fire Resistance'),{slot:'Helmet'});
const now=Date.parse('2026-12-09T12:00:00Z'),fresh='2026-12-08T12:00:00Z',stale='2026-11-24T16:40:08Z';
const freshPrices=(baseDate=fresh)=>({now,key:'fixture',quote:()=>({cost_class:'unknown'}),base:()=>({base_price_chaos:3,date:baseDate,source:'fixture BaseType',warnings:baseDate===stale?[{code:'stale_snapshot'}]:[]})});
// Episodes: 4 failures (5 Chaos each) then a success (3 Chaos + 1 Alchemy), repeated.
const episodes=(wins,each=5)=>Array.from({length:wins*each},(_,i)=>i%each===each-1?{outcome:'success',spent:{'Chaos Orb':3,'Orb of Alchemy':1}}:{outcome:'step_limit',spent:{'Chaos Orb':5}});
const route=(policy,wins,chaos)=>({policy,family:null,status:wins?'estimated':'unknown',success_rate:wins/(wins*5||1),low_sample:wins<5,
 estimate:{episodes:wins*5,simulation:{outcomes:{success:wins},episode_spend:episodes(wins)},cost:wins?{per_success_with_bench:{'Chaos Orb':23},chaos}:{class:'unknown'}}});
const priced={chaos:24,basis:[{currency:'Orb of Alchemy',chaos_each:1,date:fresh}],dates:[fresh]};
const fakeCompare=routes=>{const calls=[];const f=(a,o)=>{calls.push(o);return {routes,omitted:[]};};f.calls=calls;return f;};

test('request contract: mode and k provenance, invalid values rejected',()=>{
 const d=craftPricingOptions({});
 assert.equal(d.mode,null);assert.equal(d.k.provenance,'assumed');assert.equal(d.routes,'basic');assert.equal(d.base_cost,'snapshot');
 const r=craftPricingOptions({acquisition_mode:'buy',craft_pricing:{k:{low:0.8,high:1.5,source:'user statement',date:fresh},routes:'full'}});
 assert.deepEqual([r.mode,r.k.low,r.k.high,r.k.provenance,r.routes],['buy',0.8,1.5,'request','full']);
 for(const bad of [{acquisition_mode:'steal'},{craft_pricing:{k:{low:1,high:2}}},{craft_pricing:{k:{low:2,high:1,source:'x'}}},{craft_pricing:{nope:1}},{craft_pricing:{routes:'all'}},{craft_pricing:{episodes:0}}])
  assert.throws(()=>craftPricingOptions(bad));
 assert.equal(craftPricingRequested({}),false);assert.equal(craftPricingRequested({acquisition_mode:'craft'}),true);assert.equal(craftPricingRequested(null),false);
});

test('spend per success is a deterministic bootstrap with failures included',()=>{
 const e=episodes(8),unit={'Chaos Orb':1,'Orb of Alchemy':1};
 const a=spendPerSuccess(e,unit,{seed:3}),b=spendPerSuccess(e,unit,{seed:3});
 assert.deepEqual(a,b);assert.equal(a.renewal_mean,24);assert(a.p10<=a.p50&&a.p50<=a.p90);assert(a.p90>a.renewal_mean);
 assert.equal(spendPerSuccess([{outcome:'step_limit',spent:{'Chaos Orb':1}}],unit),null);
 assert.throws(()=>spendPerSuccess(e,{'Chaos Orb':1}),/unit price missing/);
});

test('fresh prices give craft_estimated with p90 + base; never a quote',()=>{
 const cmp=fakeCompare([route('alch_chaos',8,priced),route('essence:x',6,{...priced,chaos:30})]);
 const p=rareCraftPrice(acq,{prices:freshPrices(),compare:cmp,routes:'basic'});
 assert.equal(p.status,'estimated');assert.equal(p.cost_class,'craft_estimated');assert(p.never.includes('within_budget')&&p.never.includes('quote'));
 assert.equal(cmp.calls[0].keep_episodes,true);assert.equal(cmp.calls[0].routes,null);
 assert.equal(p.base_component.status,'estimated');assert.equal(p.base_component.chaos,3);
 assert.equal(p.total.high,Math.round((p.spend_per_success.p90+3)*100)/100);assert.equal(p.total.complete,true);assert.equal(p.total.mean,27);
 const m=modeIntervals(p,{low:0.5,high:2,provenance:'request',source:'s'});
 assert.deepEqual(m.craft,{low:p.total.low,high:p.total.high,k:1});
 assert.equal(m.buy.low,Math.round(0.5*p.total.low*100)/100);assert.equal(m.buy.high,Math.round(2*p.total.high*100)/100);
 // k > 1 on the low side never raises the buy floor above the craft floor.
 assert.equal(modeIntervals(p,{low:1.5,high:3,provenance:'request'}).buy.low,p.total.low);
 assert.equal(modeIntervals({status:'unknown'}),null);
});

test('stale Currency, low sample, stale base and excluded operations stay unknown or lower-bound',()=>{
 const staleChaos={chaos:null,reason:'currency_price_unknown',missing:['Orb of Alchemy']};
 const s=rareCraftPrice(acq,{prices:freshPrices(),compare:fakeCompare([route('alch_chaos',8,staleChaos)])});
 assert.equal(s.status,'unknown');assert.equal(s.cost_class,'unknown');assert.equal(s.reason,'currency_price_unknown');assert.equal(s.total,undefined);
 const low=rareCraftPrice(acq,{prices:freshPrices(),compare:fakeCompare([route('alch_chaos',3,priced),route('x',0)])});
 assert.equal(low.reason,'low_sample');assert(low.reasons.includes('no_success_in_episodes'));
 const none=rareCraftPrice(acq,{prices:freshPrices(),compare:fakeCompare([route('alch_chaos',0)])});
 assert.equal(none.reason,'no_success_in_episodes');
 const sb=rareCraftPrice(acq,{prices:freshPrices(stale),compare:fakeCompare([route('alch_chaos',8,priced)])});
 assert.equal(sb.status,'estimated');assert.equal(sb.base_component.reason,'stale_base_price');assert.equal(sb.total.complete,false);assert.deepEqual(sb.total.lower_bound_only_for,['base']);
 const om=rareCraftPrice(acq,{prices:null,base_cost:'omitted',compare:fakeCompare([route('alch_chaos',8,priced)])});
 assert.equal(om.total.complete,true);assert.equal(om.total.base_omitted_by_request,true);
 const sock=rareAcquisition(text('+107 to maximum Life').replace('Implicits: 0','Sockets: B-B-B-B\nImplicits: 0'),{slot:'Helmet'});
 const so=rareCraftPrice(sock,{prices:freshPrices(),compare:fakeCompare([route('alch_chaos',8,priced)])});
 assert.equal(so.excluded_operations[0].op,'sockets');assert.deepEqual(so.total.lower_bound_only_for,['sockets']);
});

test('influence, eldritch implicits and incomplete records are not estimable',()=>{
 const never=()=>{throw Error('must not simulate');};
 assert.equal(rareCraftPrice({...acq,complete:false,reasons:['influenced_base']},{compare:never}).reason,'influence');
 assert.equal(rareCraftPrice({...acq,complete:false,reasons:['implicit_source_unverified:X']},{compare:never}).reason,'implicit_source_unverified');
 assert.equal(rareCraftPrice({...acq,operations:[...acq.operations,{op:'implicit',mod:'M',source:'eldritch_exarch'}]},{compare:never}).reason,'implicit_outside_route');
 assert.equal(rareCraftPrice({...acq,structural:{status:'fail',failures:['crafted_modifier_limit']}},{compare:never}).reason,'item_structurally_impossible');
 assert.equal(rareCraftPrice(null,{compare:never}).status,'not_estimable');
});

test('quote-request rows: cached per variant, bounded, market reference untouched',()=>{
 clearCraftPriceCache();let calls=0;
 const price=a=>{calls++;return rareCraftPrice(a,{prices:freshPrices(),compare:fakeCompare([route('alch_chaos',8,priced)])});};
 const doc={schema:'poe-quote-requests/2',requests:[{id:'item:Helmet',variant:'a'.repeat(64),acquisition:acq,market_reference:{cost_class:'unknown'}},{id:'item:Ring',variant:'b'.repeat(64),acquisition:acq},{id:'gem:1',variant:'c'.repeat(64),kind:'gem'}]};
 const options=craftPricingOptions({acquisition_mode:'craft'});
 const a=priceCraftRequests(doc,{options,price,limit:1});
 assert.equal(a.requests[0].craft_price.cost_class,'craft_estimated');assert.equal(a.requests[1].craft_price.status,'omitted');assert.equal(a.requests[2].craft_price,undefined);
 assert.deepEqual(a.requests[0].market_reference,{cost_class:'unknown'});assert.equal(a.craft_pricing.mode,'craft');
 const b=priceCraftRequests(doc,{options,price,limit:1});
 assert.equal(calls,2);assert.equal(b.requests[1].craft_price.status,'estimated');
 priceCraftRequests(doc,{options,price});assert.equal(calls,2);
 clearCraftPriceCache();
});

test('kit verdict: estimated within/over/unknown, mode invariant, separate from confirmed',()=>{
 const p=hi=>({status:'estimated',total:{complete:true,lower_bound_only_for:[]},modes:{craft:{low:hi/2,high:hi},buy:{low:hi/4,high:hi*2}},best_route:'alch_chaos'});
 const ledger={status:'unconfirmed',exact_chaos:{low:10,high:10},estimated_chaos:{low:0,high:0},feasibility:{status:'pass'},
  components:[{id:'item:A',variant:'x'},{id:'item:B',variant:'y'}],unknown:[{id:'item:A',reasons:['variant_quote_missing']},{id:'item:B',reasons:['variant_quote_missing']}]};
 const rows=(a,b)=>[{id:'item:A',variant:'x',craft_price:a},{id:'item:B',variant:'y',craft_price:b}];
 const w=craftBudget({ledger,requests:rows(p(20),p(30)),budgetChaos:300,mode:'craft'});
 assert.equal(w.status,'estimated_within_budget');assert.equal(w.by_mode.craft.high,60);assert(w.never.includes('within_budget'));assert.notEqual(w.status,'within_budget');
 const both=craftBudget({ledger,requests:rows(p(20),p(30)),budgetChaos:300});
 assert.equal(both.verdict,'estimated_within_budget');assert.equal(both.basis,'mode_invariant');
 const amb=craftBudget({ledger,requests:rows(p(100),p(100)),budgetChaos:300});
 assert.equal(amb.by_mode.craft.verdict,'estimated_within_budget');assert.equal(amb.by_mode.buy.verdict,'unknown');assert.equal(amb.verdict,null);assert.equal(amb.reason,'acquisition_mode_unknown');
 const over=craftBudget({ledger,requests:rows(p(700),{status:'unknown',reason:'currency_price_unknown'}),budgetChaos:300,mode:'craft'});
 assert.equal(over.status,'estimated_over_budget');assert.equal(over.unpriced[0].reason,'currency_price_unknown');
 const unk=craftBudget({ledger,requests:rows(p(20),{status:'unknown',reason:'low_sample'}),budgetChaos:300,mode:'craft'});
 assert.equal(unk.status,'unknown');assert.equal(unk.reason,'unpriced_components');
 const lower=craftBudget({ledger,requests:rows(p(20),{...p(20),total:{complete:false,lower_bound_only_for:['sockets']}}),budgetChaos:300,mode:'craft'});
 assert.equal(lower.status,'unknown');assert.equal(lower.reason,'lower_bound_only_components');
 assert.equal(craftBudget({ledger,requests:rows(p(20),p(30)),budgetChaos:null}).reason,'budget_unknown');
 assert.equal(craftBudget({ledger:{...ledger,feasibility:{status:'unknown'}},requests:rows(p(20),p(30)),budgetChaos:300,mode:'craft'}).status,'unknown');
});

test('k calibration per class from dated quotes; lab-record shaped output',()=>{
 const v=c=>c.repeat(64);
 const obs=[
  {id:'item:Helmet',variant:v('a'),slot:'Helmet',target_tiers:3,bench:false,craft_chaos:{low:40,high:100},quote:{low:60,high:80,currency:'chaos',date:fresh,source:'user trade note'}},
  {id:'item:Belt',variant:v('b'),slot:'Helmet',target_tiers:3,bench:false,craft_chaos:200,quote:{low:100,high:150,currency:'chaos',date:fresh,source:'user trade note'}},
  {id:'item:Ring',variant:v('c'),slot:'Ring',target_tiers:4,bench:true,craft_chaos:50,quote:{low:100,high:100,currency:'chaos',date:fresh,source:'u'}},
  {id:'item:Old',variant:v('d'),slot:'Ring',target_tiers:4,bench:true,craft_chaos:50,quote:{low:1,high:1,currency:'chaos',date:stale,source:'u'}},
  {id:'item:Div',variant:v('e'),slot:'Ring',target_tiers:4,bench:true,craft_chaos:50,quote:{low:1,high:1,currency:'divine',date:fresh,source:'u'}}];
 const c=calibrateK(obs,{now});
 assert.equal(c.accepted,3);assert.equal(c.rejected.length,2);assert.equal(c.provenance,'calibrated_from_dated_quotes');
 const h=c.classes.find(x=>x.slot==='Helmet');assert.equal(h.n,2);assert.equal(h.k_low,0.5);assert.equal(h.k_high,0.8);assert.equal(h.low_sample,true);
 assert.equal(c.classes.find(x=>x.slot==='Ring').k_low,2);
 assert.equal(c.lab_record.type,'experiment');assert.equal(c.lab_record.evidence[0].kind,'note');assert(c.lab_record.evidence[0].data.classes.length===2);
 assert.equal(calibrateK([]).provenance,'assumed');
});

test('ledger refuses craft_estimated as a quote',()=>{
 assert.throws(()=>importLocalQuotes({schema:'poe-local-prices/2',league:'L',platform:'pc',quotes:[{id:'item:A',variant:'a'.repeat(64),source:'s',date:fresh,cost_class:'craft_estimated',currency:'chaos',low:1,high:1}]}),/craft_estimated/);
});

test('real craft-lab simulation: one easy target with fresh fixture prices',()=>{
 const easy={...acq,craftsim_scenario:{...acq.craftsim_scenario,target:{all:[acq.craftsim_scenario.target.all[1]]}}};
 const prices={now,key:'fx',base:()=>({base_price_chaos:2,date:fresh,source:'fixture'}),inconsistent_categories:new Set(),
  quote:c=>c.name==='Orb of Alchemy'?{cost_class:'exact',chaos:0.5,date:fresh,source:'fixture'}:{cost_class:'unknown',chaos:null}};
 const p=rareCraftPrice(easy,{prices,routes:'alch_chaos',episodes:30,max_steps:30,seed:2});
 assert.equal(p.status,'estimated',JSON.stringify(p.reasons));assert.equal(p.best_route,'alch_chaos');assert(p.total.high>=p.total.low);assert(p.total.high>2);
 assert.equal(p.routes.length,1);assert.equal(DEFAULT_K.provenance,'assumed');
 const stale_=rareCraftPrice(easy,{prices:{...prices,quote:c=>c.name==='Orb of Alchemy'?{cost_class:'exact',chaos:0.5,date:stale,source:'fixture'}:{cost_class:'unknown'}},routes:'alch_chaos',episodes:30,max_steps:30,seed:2});
 assert.equal(stale_.status,'unknown');assert.equal(stale_.reason,'currency_price_unknown');
});

// Wiring is checked against explicit price contexts, so the verdicts do not depend on how fresh the local
// snapshot is: a stale context must keep Chaos unknown, a fresh one must give an estimate (never a pass).
const wiringFixture=()=>{
 const easy={...acq,craftsim_scenario:{...acq.craftsim_scenario,target:{all:[acq.craftsim_scenario.target.all[1]]}}};
 const doc={schema:'poe-quote-requests/2',requests:[{id:'item:Helmet',variant:'a'.repeat(64),acquisition:easy},{id:'item:Gloves',variant:'b'.repeat(64),acquisition:{...acq,complete:false,reasons:['implicit_source_unverified:X']}}]};
 const request={acquisition_mode:null,craft_pricing:{routes:'alch_chaos',episodes:20,max_steps:20}};
 const ledger={exact_chaos:{low:0,high:0},estimated_chaos:{low:0,high:0},feasibility:{status:'pass'},components:doc.requests.map(r=>({id:r.id,variant:r.variant})),unknown:doc.requests.map(r=>({id:r.id,reasons:['variant_quote_missing']}))};
 const ctx=date=>({now,key:'wiring-'+date,inconsistent_categories:new Set(),base:()=>({base_price_chaos:2,date,source:'fixture BaseType',warnings:date===stale?[{code:'stale_snapshot'}]:[]}),
  quote:c=>c.name==='Orb of Alchemy'?{cost_class:'exact',chaos:0.5,date,source:'fixture'}:c.name==='Chaos Orb'?{cost_class:'exact',chaos:1,date,source:'fixture'}:{cost_class:'unknown',chaos:null}});
 return {doc,request,ledger,stalePrices:ctx(stale),freshPrices:ctx(fresh)};
};

test('finalize/workflow wiring: stale price context keeps opt-in rows unknown; counts and guide line',async()=>{
 const {craftPricedRequests,craftBudgetReport}=await import('../scripts/price-finalize.mjs');
 const {craftEstimateCounts,prototypeGuide}=await import('../scripts/design-workflow.mjs');
 clearCraftPriceCache();
 const {doc,request,ledger,stalePrices}=wiringFixture();
 assert.equal(craftPricedRequests(doc,{request:{}}),doc);
 const qr=priceCraftRequests(doc,{options:craftPricingOptions(request),prices:stalePrices});
 // Stale Currency prices: Chaos stays unknown, nothing becomes a pass.
 assert.equal(qr.requests[0].craft_price.cost_class,'unknown');assert.equal(qr.requests[0].craft_price.reason,'currency_price_unknown');
 assert.equal(qr.requests[1].craft_price.reason,'implicit_source_unverified');
 const kit=craftBudgetReport(qr,ledger,{request,budgetChaos:300});
 assert.equal(kit.status,'unknown');assert.equal(kit.counts.unpriced,2);
 assert.equal(craftBudgetReport(doc,ledger,{}).status,'omitted');
 const counts=craftEstimateCounts(qr);
 assert.equal(counts.rares,2);assert.equal(counts.estimated,0);assert.equal(counts.unknown,2);assert.equal(counts.by_status.not_estimable,1);
 const guide=prototypeGuide({status:'unconfirmed',budget:{status:'unconfirmed',unknown:[]},craft_budget:kit},{});
 assert.match(guide,/Оценка через крафт/);assert.match(guide,/craft_budget\.status/);
 clearCraftPriceCache();
});

test('finalize/workflow wiring: fresh price context gives an estimate that is never a quote or a confirmed pass',async()=>{
 const {craftBudgetReport}=await import('../scripts/price-finalize.mjs');
 const {craftEstimateCounts}=await import('../scripts/design-workflow.mjs');
 clearCraftPriceCache();
 const {doc,request,ledger,freshPrices}=wiringFixture();
 const qr=priceCraftRequests(doc,{options:craftPricingOptions(request),prices:freshPrices});
 const p=qr.requests[0].craft_price;
 assert.equal(p.status,'estimated',JSON.stringify(p.reason));assert.equal(p.cost_class,'craft_estimated');assert(p.never.includes('quote')&&p.never.includes('within_budget'));
 assert.equal(qr.requests[1].craft_price.reason,'implicit_source_unverified');
 const kit=craftBudgetReport(qr,ledger,{request,budgetChaos:300});
 // One component stays unpriced, so the kit verdict cannot be within budget.
 assert.equal(kit.status,'unknown');assert.equal(kit.counts.unpriced,1);
 const counts=craftEstimateCounts(qr);
 assert.equal(counts.rares,2);assert.equal(counts.estimated,1);assert.equal(counts.unknown,1);assert.equal(counts.by_status.not_estimable,1);
 clearCraftPriceCache();
});

test('finalize wiring on the local snapshot: opt-in rows are priced or unknown with a reason, never a quote',async()=>{
 const {craftPricedRequests}=await import('../scripts/price-finalize.mjs');
 clearCraftPriceCache();
 const {doc,request}=wiringFixture();
 const qr=craftPricedRequests(doc,{request});
 assert.equal(qr.craft_pricing.options.routes,'alch_chaos');assert.equal(qr.craft_pricing.k.provenance,'assumed');
 const p=qr.requests[0].craft_price;
 assert(['craft_estimated','unknown'].includes(p.cost_class));assert.notEqual(p.cost_class,'quote');
 if(p.status==='estimated')assert.equal(p.cost_class,'craft_estimated');
 else assert(['currency_price_unknown','no_price_context','low_sample','no_success_in_episodes'].includes(p.reason),p.reason);
 assert.equal(qr.requests[1].craft_price.reason,'implicit_source_unverified');
 clearCraftPriceCache();
});
