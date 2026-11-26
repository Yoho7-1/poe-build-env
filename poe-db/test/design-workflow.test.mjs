import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {workflow,prototypeHandoff} from '../scripts/design-workflow.mjs';
import {REQUIRED_DELIVERY_CHECKS} from '../scripts/build-feasibility.mjs';
test('workflow records failed stages without reading missing report',()=>{const out=fs.mkdtempSync(path.join(os.tmpdir(),'poe-flow-'));try{const r=workflow({request:{},out,run:()=>{throw Object.assign(Error('initialization failed'),{code:3221225794});}});assert.equal(r.status,'failed');assert.equal(r.stages[0].error.code,3221225794);assert.equal(r.prototype,null);}finally{fs.rmSync(out,{recursive:true,force:true});}});
test('prototype handoff rejects hard failures and edited XML, retains unknown budget',()=>{const out=fs.mkdtempSync(path.join(os.tmpdir(),'poe-flow-'));try{const xml=path.join(out,'base.xml'),state=xml+'.json';fs.writeFileSync(xml,'control');fs.writeFileSync(state,JSON.stringify({xml:'control',key:'bound',validation:{valid:true},checks:Object.fromEntries(REQUIRED_DELIVERY_CHECKS.map(k=>[k,{status:k==='items'?'unknown':'pass'}]))}));const row={xml,state_file:state,state_key:'bound',export_valid:true,metrics:{boss_dps:10},ledger:{status:'unconfirmed'},failures:[]};const r=prototypeHandoff([row],{budget:{amount:5}});assert(r);assert.equal(r.prototype_gate.eligible,false);assert.equal(r.certified,false);assert.deepEqual(r.prototype_gate.unknown_checks,['items']);assert.equal(prototypeHandoff([{...row,failures:[{code:'minimum_boss_dps'}]}],{}),null);fs.writeFileSync(xml,'changed');assert.equal(prototypeHandoff([row],{}),null);}finally{fs.rmSync(out,{recursive:true,force:true});}});
