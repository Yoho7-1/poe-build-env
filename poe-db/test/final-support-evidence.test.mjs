import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {finalSupportEvidence} from '../scripts/final-support-evidence.mjs';
const xml=fs.readFileSync(new URL('../fixtures/fireball-control.xml',import.meta.url));
test('final diagnostic caps failed calls, forces fresh and keeps unknown',()=>{
 let calls=0;const r=finalSupportEvidence({xml,state:{key:'a'},budgetCalcs:6,calculate:args=>{calls++;assert.equal(args.noCache,true);throw Error('stopped');}});
 assert.equal(calls,1);assert.equal(r.budget.used,1);assert.equal(r.status,'unknown');assert.equal(r.reason,'stopped');assert.equal(r.strong_supports,'unknown');
 const omitted=finalSupportEvidence({xml,budgetCalcs:0,calculate:()=>assert.fail()});assert.equal(omitted.reason,'omitted_budget');assert.equal(omitted.budget.used,0);
});
test('final evidence hash changes with exact XML and records calculation contract',()=>{
 const calculate=()=>({main_skill:{id:'Fireball'},output:{CombinedDPS:10},calculation_contract_sha256:'contract',applied_supports:[]});
 const a=finalSupportEvidence({xml,budgetCalcs:1,calculate}),b=finalSupportEvidence({xml:Buffer.concat([xml,Buffer.from('\n')]),budgetCalcs:1,calculate});
 assert.notEqual(a.xml_sha256,b.xml_sha256);assert.equal(a.baseline.contract,'contract');assert.equal(a.budget.used,1);
});
