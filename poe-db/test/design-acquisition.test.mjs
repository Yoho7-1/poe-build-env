import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {rareAcquisition,rareVariants} from '../scripts/design-acquisition.mjs';
import {kitManifest,quoteKit} from '../scripts/price-ledger.mjs';
import {quoteRequests} from '../scripts/price-finalize.mjs';
import {runPob} from '../scripts/pob.mjs';
import {projectRoot} from '../scripts/workspace.mjs';

const helmet=['Rarity: RARE','Test Rare','Hubris Circlet','Item Level: 84','Quality: 0','Sockets: B-B-B-B','Implicits: 2',
 '{exarch}14% of Physical Damage taken Recouped as Life','{eater}24% increased Attack Damage',
 '+107 to maximum Life','+39% to Fire Resistance','+39% to Cold Resistance','+40 to Intelligence'].join('\n');

test('rare acquisition lists operations and neighbours stay consistent',()=>{
 const a=rareAcquisition(helmet,{slot:'Helmet'});
 assert.equal(a.complete,true,a.reasons.join(','));assert.equal(a.probability,null);assert.equal(a.cost,null);
 assert.deepEqual(a.operations.filter(o=>o.op==='implicit').map(o=>o.source).sort(),['eldritch_eater','eldritch_exarch']);
 assert.equal(a.operations.filter(o=>o.op==='natural_affix').length,4);
 assert.equal(a.craftsim_scenario.target.all.length,4);assert.equal(a.craftsim_scenario.item.base,'Hubris Circlet');
 const {variants,coverage}=rareVariants({text:helmet,slot:'Helmet',limit:6});
 assert(variants.length>=3);assert.equal(coverage.produced,variants.length);
 assert(new Set(variants.map(v=>v.operation.op)).size>=2);
 for(const v of variants){
  const text=v.changes.replace_items[0].text;assert.notEqual(text,helmet);assert(v.acquisition.complete);
  assert(text.includes('Sockets: B-B-B-B')&&text.includes('{exarch}14% of Physical Damage taken Recouped as Life'));
  const n=text.split('\n').length;assert.equal(n,v.operation.op==='drop'?helmet.split('\n').length-1:helmet.split('\n').length);
 }
 // Unknown lines are not repaired or guessed: no variants and an explicit reason.
 const broken=helmet.replace('+40 to Intelligence','+999% increased Nonsense');
 assert.equal(rareAcquisition(broken).complete,false);
 assert.equal(rareVariants({text:broken,slot:'Helmet'}).coverage.skipped,'unmatched_explicit_lines');
 assert.equal(rareAcquisition('Rarity: UNIQUE\nX\nY'),null);
});

test('PoB-saved rare variant keeps acquisition and stays unpriced without a quote',()=>{
 const base=path.join(projectRoot,'poe-db/fixtures/fireball-control.xml');
 const dir=fs.mkdtempSync(path.join(projectRoot,'research/lab/designs/acq-test-')),out=path.join(dir,'variant.xml');
 const v=rareVariants({text:helmet,slot:'Helmet',limit:1}).variants[0];
 runPob({input:fs.readFileSync(base),changes:{replace_items:[{slot:'Helmet',text:v.changes.replace_items[0].text}]},scenario:'sustained',saveXml:out});
 const manifest=kitManifest(out),row=manifest.components.find(c=>c.id==='item:Helmet');
 assert(row?.acquisition?.complete,JSON.stringify(row?.acquisition?.reasons));
 const ledger=quoteKit(manifest,{schema:'poe-local-prices/1',league:'L',platform:'pc',quotes:[]},{league:'L',platform:'pc',budgetChaos:1000});
 assert.notEqual(ledger.status,'within_budget');
 const req=quoteRequests([{index:1,ledger}]).requests.find(r=>r.id==='item:Helmet');
 assert.equal(req.variant,row.variant);assert(req.acquisition.operations.length);
});

test('price-aware allocation rotates categories and skips tried moves',async()=>{
 const {allocateMoves,pricePressure}=await import('../scripts/design-local-search.mjs');
 const pool=[{id:'d',kind:'downgrade'},{id:'s',kind:'simplification'},{id:'r1',kind:'rare',operation:{op:'drop'}},{id:'r2',kind:'rare',operation:{op:'raise'}},{id:'u',kind:'item'},{id:'t',kind:'tree'}];
 assert.equal(pricePressure({status:'over_budget'}),'reduce');assert.equal(pricePressure({status:'unconfirmed'}),'explore');
 assert.deepEqual(allocateMoves(pool,{pressure:'reduce',cursor:0,limit:1}).moves.map(m=>m.id),['d']);
 assert.deepEqual(allocateMoves(pool,{pressure:'reduce',cursor:1,limit:1}).moves.map(m=>m.id),['r1']);
 assert.deepEqual(allocateMoves(pool,{pressure:'improve',cursor:0,limit:1}).moves.map(m=>m.id),['r2']);
 assert.deepEqual(allocateMoves(pool,{pressure:'reduce',cursor:0,limit:1,tried:new Set(['d'])}).moves.map(m=>m.id),['r1']);
 assert.deepEqual(allocateMoves(pool,{pressure:'improve',limit:4}).moves.map(m=>m.id),['r2','u','t','r1']);
});
