import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteKit,importLocalQuotes} from '../scripts/price-ledger.mjs';

// Explicit SYNTHETIC evidence for unit fixtures, not a legacy quote migration.
function syntheticEvidence(manifest,data){
 manifest.feasibility={status:'pass'};data.schema='poe-local-prices/2';
 for(const c of manifest.components){c.identity_schema='poe-delivered-component/2';c.quantity=1;}
 for(const q of data.quotes){q.identity_schema='poe-delivered-component/2';q.quantity=1;
  q.price_evidence={scope:'delivered_variant',variant:q.variant,quantity:1,source:'SYNTHETIC delivered observation',date:q.date,league:data.league,platform:data.platform,currency:q.currency,low:q.low,high:q.high,includes:q.includes??[]};
  q.availability={...q.availability,variant:q.variant,quantity:1,date:q.date,league:data.league,platform:data.platform};
 }
}

test('complete kit distinguishes exact budget, estimates, missing operations and currencies',()=>{
 const manifest={xml_sha256:'test',components:[{id:'item:Helmet',variant:'a'.repeat(64),includes:['links','operations']}],limitations:[]};
 const q={id:'item:Helmet',variant:'a'.repeat(64),source:'manual observation',date:new Date().toISOString(),cost_class:'exact',currency:'chaos',low:5,high:5,includes:['links','operations'],availability:{status:'confirmed',source:'manual listing'}};
 const data={schema:'poe-local-prices/1',league:'Test',platform:'pc',quotes:[q]},ctx={league:'Test',platform:'pc',budgetChaos:10};
 syntheticEvidence(manifest,data);
 assert.equal(quoteKit(manifest,data,ctx).status,'within_budget');
 assert.equal(quoteKit(manifest,data,{...ctx,budgetChaos:4}).status,'over_budget');
 assert.equal(quoteKit(manifest,{...data,quotes:[{...q,cost_class:'estimated'}]},ctx).status,'estimated');
 for(const change of [{currency:'divine'},{includes:[]},{availability:null},{variant:'b'.repeat(64)},{date:'2020-01-01'}])assert.equal(quoteKit(manifest,{...data,quotes:[{...q,...change}]},ctx).status,'unconfirmed');
 assert.throws(()=>importLocalQuotes({...data,quotes:[q,q]}),/Duplicate/);
});

test('explicit dated Divine rate converts complete exact kit only in matching market',()=>{
 const c={id:'gem:1:1',variant:'a'.repeat(64)},date=new Date().toISOString();
 const q={...c,date,source:'synthetic',cost_class:'exact',currency:'divine',low:2,high:2,availability:{status:'confirmed',source:'synthetic'}};
 const data={schema:'poe-local-prices/1',league:'Test',platform:'pc',quotes:[q],conversion:{from:'divine',to:'chaos',rate:100,date,source:'synthetic agreed rate',confirmed:true,league:'Test',platform:'pc'}};
 const manifest={components:[c],limitations:[]},ctx={league:'Test',platform:'pc',budgetChaos:201};
 syntheticEvidence(manifest,data);
 assert.equal(quoteKit(manifest,data,ctx).status,'within_budget');
 assert.equal(quoteKit(manifest,data,ctx).exact_chaos.high,200);
 assert.equal(quoteKit(manifest,{...data,conversion:{...data.conversion,platform:'console'}},ctx).status,'unconfirmed');
});
test('quote requests carry dated market references; the draft never confirms acquisition',async()=>{
 const {marketReferences,quoteDraft}=await import('../scripts/price-finalize.mjs');
 const {quoteKit}=await import('../scripts/price-ledger.mjs');
 const v=c=>c.repeat(64);
 const doc={schema:'poe-quote-requests/1',requests:[
  {id:'item:Body Armour',variant:v('a'),kind:'item',description:'Rarity: UNIQUE\nTabula Rasa\nSimple Robe',includes:['links','implicits','anoint','operations']},
  {id:'gem:1:1',variant:v('b'),kind:'gem',description:'Fireball 20/20'},
  {id:'item:Helmet',variant:v('c'),kind:'item',description:'Rarity: RARE\nX\nHubris Circlet',acquisition:{slot:'Helmet'}}]};
 const fake={db:null};const ctxCalls=[];
 const withContext=fn=>{ctxCalls.push(1);return fn(null);};
 const r=marketReferences(doc,{withContext});
 assert.equal(r.requests[2].market_reference.cost_class,'unknown');assert.match(r.requests[2].market_reference.reason,/rare/);
 assert.match(r.requests[0].market_reference.reason,/unavailable/);
 // Real snapshot when present: the unique gets a dated source; the draft copies exact rows only, as market_snapshot.
 const {withPriceContext}=await import('../scripts/design-variants.mjs');
 const live=marketReferences({...doc,requests:doc.requests.map(x=>({...x,variant:x.variant.replace(/./,'d')}))},{withContext:withPriceContext});
 const u=live.requests[0].market_reference;
 if(u.cost_class!=='unknown'){assert(u.source&&u.date);}
 const draft=quoteDraft(live,{league:'Covens of Umbra'});
 assert.deepEqual(draft.quotes,[]);assert(draft.requests.every(r=>r.price_evidence===null));
 if(draft.quotes.length){const m={components:live.requests.filter(x=>draft.quotes.some(q=>q.id===x.id)).map(x=>({id:x.id,variant:x.variant,kind:x.kind,includes:x.includes??[]}))};
  const k=quoteKit(m,draft,{league:'Covens of Umbra',platform:'pc',now:Date.parse(draft.quotes[0].date)+1000});
  assert(k.components.every(c=>c.cost_class==='unknown'&&c.reasons.includes('acquisition_unconfirmed')));}
});
