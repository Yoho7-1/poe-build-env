import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteKit,importLocalQuotes} from '../scripts/price-ledger.mjs';
test('complete kit distinguishes exact budget, estimates, missing operations and currencies',()=>{
 const manifest={xml_sha256:'test',components:[{id:'item:Helmet',variant:'a'.repeat(64),includes:['links','operations']}],limitations:[]};
 const q={id:'item:Helmet',variant:'a'.repeat(64),source:'manual observation',date:new Date().toISOString(),cost_class:'exact',currency:'chaos',low:5,high:5,includes:['links','operations'],availability:{status:'confirmed',source:'manual listing'}};
 const data={schema:'poe-local-prices/1',league:'Test',platform:'pc',quotes:[q]},ctx={league:'Test',platform:'pc',budgetChaos:10};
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
 assert.equal(quoteKit(manifest,data,ctx).status,'within_budget');
 assert.equal(quoteKit(manifest,data,ctx).exact_chaos.high,200);
 assert.equal(quoteKit(manifest,{...data,conversion:{...data.conversion,platform:'console'}},ctx).status,'unconfirmed');
});
