import {operationLock} from '../scripts/operation-lock.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {workflow,prototypeHandoff,robustnessMatches} from '../scripts/design-workflow.mjs';
import {REQUIRED_DELIVERY_CHECKS} from '../scripts/build-feasibility.mjs';
test('workflow records failed stages without reading missing report',()=>{const out=fs.mkdtempSync(path.join(os.tmpdir(),'poe-flow-'));try{const r=workflow({request:{},out,run:()=>{throw Object.assign(Error('initialization failed'),{code:3221225794});}});assert.equal(r.status,'failed');assert.equal(r.stages[0].error.code,3221225794);assert.equal(r.prototype,null);}finally{fs.rmSync(out,{recursive:true,force:true});}});
test('prototype handoff rejects hard failures and edited XML, retains unknown budget',()=>{const out=fs.mkdtempSync(path.join(os.tmpdir(),'poe-flow-'));try{const xml=path.join(out,'base.xml'),state=xml+'.json';fs.writeFileSync(xml,'control');fs.writeFileSync(state,JSON.stringify({xml:'control',key:'bound',validation:{valid:true},checks:Object.fromEntries(REQUIRED_DELIVERY_CHECKS.map(k=>[k,{status:k==='items'?'unknown':'pass'}]))}));const row={xml,state_file:state,state_key:'bound',export_valid:true,metrics:{boss_dps:10},ledger:{status:'unconfirmed'},failures:[]};const r=prototypeHandoff([row],{budget:{amount:5}});assert(r);assert.equal(r.prototype_gate.eligible,false);assert.equal(r.certified,false);assert.deepEqual(r.prototype_gate.unknown_checks,['items','mechanics:unjudgeable']);assert.equal(prototypeHandoff([{...row,failures:[{code:'minimum_boss_dps'}]}],{}),null);fs.writeFileSync(xml,'changed');assert.equal(prototypeHandoff([row],{}),null);}finally{fs.rmSync(out,{recursive:true,force:true});}});

test('workflow retains durable partial report on thrown stage and suppresses nested robustness',()=>{const out=fs.mkdtempSync(path.join(os.tmpdir(),'poe-flow-'));try{const r=workflow({request:{robustness:{budget_calcs:4}},out,run:args=>{assert.equal(args.request.robustness,undefined);fs.mkdirSync(args.out,{recursive:true});fs.writeFileSync(path.join(args.out,'report.json'),JSON.stringify({status:'partial',prototypes:[],calculations:{used:2}}));throw Error('deadline');}});assert.equal(r.stages[0].recovered,true);assert.equal(r.calculations.stages[0].used,2);assert.equal(r.certified,false);}finally{fs.rmSync(out,{recursive:true,force:true});}});

test('workflow excludes competing operation before writing output',()=>{const out=fs.mkdtempSync(path.join(os.tmpdir(),'poe-flow-'));const release=operationLock();try{assert.throws(()=>workflow({request:{},out,run:()=>assert.fail('must not calculate')}),/locked/);assert.equal(fs.existsSync(path.join(out,'report.json')),false);}finally{release();fs.rmSync(out,{recursive:true,force:true});}});

test('workflow validates caps before dispatch and reports unknown totals honestly',()=>{const out=fs.mkdtempSync(path.join(os.tmpdir(),'poe-flow-'));try{assert.throws(()=>workflow({request:{},out,generationCalcs:1,run:()=>assert.fail()}),/stage limits/);const r=workflow({request:{},out,run:()=>({status:'partial',prototypes:[],calculations:{used:3}})});assert.equal(r.calculations.total_used,3);assert.equal(r.certified,false);}finally{fs.rmSync(out,{recursive:true,force:true});}});

test('robustness identity rejects edited XML, scenario and engine even with pass verdict',()=>{const state={versions:{engine:'engine1',contract:'contract'},scenario:{name:'sustained',config:{boss:true}}};const r={xml_sha256:'2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881',baseline:{engine:'engine1',contract:'contract',scenario:'sustained',config:{boss:true}},overall:'pass'};assert(robustnessMatches(r,'x',state));assert(!robustnessMatches(r,'y',state));assert(!robustnessMatches(r,'x',{...state,versions:{engine:'engine2',contract:'contract'}}));assert(!robustnessMatches(r,'x',{...state,scenario:{name:'burst',config:{boss:true}}}));});

test('workflow refines several verified architectures with bounded equal shares',()=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'poe-architectures-'));
 try{
  const xml=fileURLToPath(new URL('../fixtures/fireball-control.xml',import.meta.url));
  const state=path.join(out,'state.json');
  fs.writeFileSync(state,JSON.stringify({xml:fs.readFileSync(xml,'utf8'),key:'bound',validation:{valid:true},checks:Object.fromEntries(REQUIRED_DELIVERY_CHECKS.map(k=>[k,{status:k==='items'?'unknown':'pass'}]))}));
  const rows=['Fireball','Freezing Pulse','Arc'].map((skill,i)=>({id:'architecture-'+i,skill,xml,state_file:state,state_key:'bound',export_valid:true,metrics:{boss_dps:100-i},failures:[]}));
  const calls=[];
  const r=workflow({request:{},out,refinementCalcs:24,run:args=>{calls.push(args);return {status:'done',prototypes:calls.length===1?rows:[],calculations:{used:2}};}});
  assert.equal(calls.length,4);assert.deepEqual(calls.slice(1).map(c=>c.budgetCalcs),[8,8,8]);assert.equal(r.refinement_allocation.evaluated,3);assert.equal(r.prototype,'prototype.xml');assert.equal(r.certified,false);
  // Delivered quote requests carry informational market references (local snapshot only).
  const qr=JSON.parse(fs.readFileSync(path.join(out,'quote-requests.json'),'utf8'));assert.match(qr.market_reference_note,/informational/);assert(qr.requests.every(x=>x.market_reference));
 }finally{fs.rmSync(out,{recursive:true,force:true});}
});
