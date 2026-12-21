import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {benchmarkDesignSearch} from '../scripts/bench-design-search.mjs';

test('benchmark preserves completed side on failure and refuses overwrite',()=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'poe-bench-'));
 let calls=0;
 try {
  assert.throws(()=>benchmarkDesignSearch({out,cases:[['Elementalist','Fireball']],notify:()=>{},generateBuild:()=>{
   if(++calls===2)throw Error('simulated interruption');
   return {prototypes:[{status:'passed',metrics:{boss_dps:100,ehp:100,weakest_max_hit:100},failures:[]}],calculations:{used:1}};
  }}),/simulated interruption/);
  const report=JSON.parse(fs.readFileSync(path.join(out,'progress.json')));
  assert.equal(report.cases[0].baseline.status,'passed');
  assert.equal(report.error,'simulated interruption');
  assert.ok(report.evidence.inputs.cards_sha256);
  assert.throws(()=>benchmarkDesignSearch({out}),/already contains/);
 }finally{fs.rmSync(out,{recursive:true,force:true});}
});

test('benchmark classifies damage regression despite improved search objective',()=>{
 const out=fs.mkdtempSync(path.join(os.tmpdir(),'poe-bench-'));
 let calls=0;
 try {
  const report=benchmarkDesignSearch({out,cases:[['Elementalist','Fireball']],notify:()=>{},generateBuild:()=>({prototypes:[{status:'passed',metrics:{boss_dps:++calls===1?100:99,ehp:110,weakest_max_hit:110},joint_search:{gain:1}}],calculations:{used:1}})});
  assert.equal(report.cases[0].status,'regression');
  assert.equal(report.counts.regression,1);
 }finally{fs.rmSync(out,{recursive:true,force:true});}
});
