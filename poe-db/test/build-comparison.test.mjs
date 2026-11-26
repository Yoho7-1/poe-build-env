import test from 'node:test';
import assert from 'node:assert/strict';
import { comparisonEligibility, compareStrength } from '../scripts/build-comparison.mjs';
const card = (id, dps=100) => ({identity:{pob_sha256:id,level:95},features:{main_skill:'Fireball'},damage:{scope:'player',dps_basis:'CombinedDPS',effective_dps:dps},tree:{points:{passive:110}},comparison_contract:{replay_verified:true,patch:'3.30',engine:'pinned',scenario_hash:'x',provider_contract_hash:'p',gem_policy:'20-21',action_scope:'continuous'}});
test('partial cards and scenario labels cannot establish comparison eligibility',()=>{
 assert.equal(comparisonEligibility({identity:{scenario:'sustained'}},{identity:{scenario:'sustained'}}).status,'unknown');
 const a=card('a'),b=card('b'); b.damage.scope='minion'; assert.equal(comparisonEligibility(a,b).status,'not_comparable');
});
test('unknown price remains a separate conditional slice; verified budget needs all market fields',()=>{
 const a=card('a'),b=card('b'); assert.equal(comparisonEligibility(a,b).slice,'conditional_unpriced');
 a.comparison_contract.budget_verified=b.comparison_contract.budget_verified=true;
 assert.equal(comparisonEligibility(a,b).status,'unknown');
 for(const c of [a,b]) Object.assign(c.comparison_contract,{budget:10,market:'pc',price_date:'2026-11-26',availability_policy:'verified'});
 assert.equal(comparisonEligibility(a,b).equal_budget,true);
 b.comparison_contract.budget=20; assert.equal(comparisonEligibility(a,b).status,'not_comparable');
});
test('strength deduplicates XML, retains signed resources, suppresses small cohort percentile',()=>{
 const a=card('a',50),b=card('b',100); a.resources={mana_sustain_per_second:-5}; b.resources={mana_sustain_per_second:5};
 const r=compareStrength(a,[a,b,b,card('c',200)]); const s=r.slices.conditional_unpriced;
 assert.equal(s.count,2); assert.equal(s.axes.dps.reference_median,150); assert.equal(s.axes.dps.delta,-100); assert.equal(s.axes.dps.percentile,null); assert.equal(s.axes.mana.delta,-10); assert.equal(r.excluded.length,2);
 const large=compareStrength(a,Array.from({length:8},(_,i)=>card(String(i),100))).slices.conditional_unpriced;
 assert.equal(large.axes.dps.percentile,0); assert.equal(large.axes.ehp.n,0);
});

test('strength CLI exposes unknown references without engine work', async()=>{
 const fs=await import('node:fs'),os=await import('node:os'),path=await import('node:path');
 const {cardCommand}=await import('../scripts/build-card.mjs');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'strength-'));
 try {const a=card('a'),b=card('b'); delete b.comparison_contract;
 const ap=path.join(dir,'a.json'),bp=path.join(dir,'b.json');fs.writeFileSync(ap,JSON.stringify(a));fs.writeFileSync(bp,JSON.stringify(b));
 const r=cardCommand(['strength',ap,bp]);assert.equal(r.excluded[0].status,'unknown');assert.equal(r.slices.conditional_unpriced.count,0);
 } finally {fs.rmSync(dir,{recursive:true,force:true});}
});
