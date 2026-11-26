import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {newPob,runPob} from '../scripts/pob.mjs';
import {calculatedState,verifyStateExport,replayDifferences} from '../scripts/design-state.mjs';
import {searchBuild} from '../scripts/design-search.mjs';
import {createRecord} from '../scripts/lab.mjs';
import {optimizeBuild,labRecordInput,replayOptimization} from '../scripts/design-optimize.mjs';

test('shared state mutation replays exact exported XML and rejects metric or byte drift', {timeout:60000},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'poe-state-export-'));
 try{
  const base=path.join(dir,'base.xml'),target=path.join(dir,'changed.xml');
  const initial=newPob({className:'Witch',level:1,scenario:'sustained',saveXml:base});
  const parent=calculatedState({xml:fs.readFileSync(base,'utf8'),run:initial,scenario:'sustained'});
  const before=JSON.stringify(parent);
  const edited=runPob({input:fs.readFileSync(base),scenario:'sustained',changes:{custom_mods:'+100 to maximum Life'},saveXml:target});
  const state=calculatedState({xml:fs.readFileSync(target,'utf8'),run:edited,scenario:'sustained',parent});
  assert.equal(state.validation.valid,true,JSON.stringify(state.validation.failures));
  assert.equal(state.revision,1);
  assert.notEqual(state.key,parent.key);
  assert.equal(JSON.stringify(parent),before);
  const checked=verifyStateExport({state,expectedRun:edited,scenario:'sustained',xml:fs.readFileSync(target,'utf8')});
  assert.equal(checked.valid,true,JSON.stringify(checked.differences));
  assert.equal(checked.state.checks.export.status,'pass');
  assert.equal(checked.run.output.Life,edited.output.Life);
  // Resources carry calculation evidence (mana unreserved/cost/sustain) instead of a blanket unknown.
  assert.ok(['pass','fail'].includes(checked.state.checks.resources.status));assert.ok(Number.isFinite(checked.state.checks.resources.mana_sustain));
  assert.equal(checked.state.checks.engine.status,'pass');assert.equal(checked.state.checks.scenarios.status,'pass');
  const wrong=structuredClone(edited);wrong.output.Life+=1;
  const drift=verifyStateExport({state,expectedRun:wrong,scenario:'sustained'});
  assert.equal(drift.valid,false);assert.ok(drift.differences.includes('output.Life'));
  assert.throws(()=>verifyStateExport({state,expectedRun:edited,scenario:'sustained',xml:state.xml+' '}),/differs/);
  // Minimal traversal of both real callers: no candidate enumeration or benchmark.
  const optimized=optimizeBuild({file:target,out:path.join(dir,'optimized.xml'),phases:[],rounds:1});
  assert.equal(optimized.export_verification.valid,true);
  const ledger=path.join(dir,'ledger.jsonl');
  const record=createRecord(labRecordInput(optimized,{input:target,options:{scenario:'sustained'}}),{file:ledger});
  const replay=replayOptimization(record.id,{out:path.join(dir,'replay.xml'),ledger});
  assert.equal(replay.result_valid,true);
  assert.equal(replay.matches,true);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'replay.xml.state.json'))).checks.export.status,'pass');
  const search=searchBuild({file:target,out:path.join(dir,'search'),budgetCalcs:6,rounds:1,width:1,cards:[]});
  // A skill-less level-1 seed generates no moves; the search must stay within the limit, not exhaust it.
  assert.ok(search.budget.used>0&&search.budget.used<=6,String(search.budget.used));
  assert.equal(search.export_verification.differences.length,0);
  const saved=JSON.parse(fs.readFileSync(path.join(dir,'search/result-state.json')));
  assert.equal(saved.key,search.export_verification.key);
  assert.equal(saved.calculation_id,search.result_calculation_id);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

test('shared state does not certify missing provenance or unknown replay metrics',()=>{
 const xml='<PathOfBuilding><Build level="1" className="Witch" ascendClassName="None"/></PathOfBuilding>';
 const state=calculatedState({xml,run:{scenario:'sustained',output:{}},scenario:'sustained'});
 assert.equal(state.validation.valid,false);
 assert.ok(state.validation.failures.includes('engine_provenance_unknown'));
 assert.equal(state.checks.tree.status,'unknown');
 assert.ok(replayDifferences({output:{}},{output:{}}).includes('output_unknown'));
 assert.ok(replayDifferences({output:{Life:10},applied_supports:['A']},{output:{Life:10},applied_supports:['B']}).includes('applied_supports'));
});

test('evidence checks: no evidence stays unknown, wrong scenario and unparsed kit mods fail',async()=>{
 const {evidenceChecks}=await import('../scripts/design-state.mjs');
 const {dbRoot}=await import('../scripts/workspace.mjs');const xml=fs.readFileSync(path.join(dbRoot,'fixtures/fireball-control.xml'),'utf8');
 const context={name:'sustained',definition:{config:{a:true}},config:null};
 const none=evidenceChecks({xml,run:{scenario:'sustained'},scenario:'sustained',context});
 assert.equal(none.engine.status,'unknown');assert.equal(none.configuration,undefined);assert.equal(none.resources.status,'unknown');assert.equal(none.resources.assessment.gameplay_sustain,'unknown');assert.equal(none.resources.assessment.continuous.mana.affordable,null);assert.equal(none.items,undefined);
 const bad=evidenceChecks({xml,run:{scenario:'burst',config:{a:false},unparsed_item_modifiers:[{slot:'Amulet',line:'x'},{slot:'Flask 2',line:'Used when Charges reach full'}]},scenario:'sustained',context});
 assert.equal(bad.scenarios.status,'fail');assert.deepEqual(bad.configuration.mismatch,['a']);assert.equal(bad.items.unparsed,1);
 assert.equal(bad.masteries.status,'pass');
});
