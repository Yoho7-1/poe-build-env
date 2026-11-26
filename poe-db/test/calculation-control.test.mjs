import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { calculationControl, withCalculationControl, currentCalculationControl, architectureProgress } from '../scripts/calculation-control.mjs';
import { generationCheckpoint } from '../scripts/design-checkpoint.mjs';
import { newPob, runPob } from '../scripts/pob.mjs';
import { runBatch } from '../scripts/analysis-engine.mjs';

test('shared engine scope counts real PoB, cache and deduplicated batch; resume retains only dispatched reservations', {timeout:60000}, () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'poe-control-'));
  try {
    const file=path.join(dir,'base.xml'),checkpoint=path.join(dir,'checkpoint.json');
    const b={used:0,left:()=>20};
    const journal=generationCheckpoint(checkpoint,[b]);
    const control=calculationControl({limit:4,save:used=>journal.chargeEngine(used)});
    journal.chargeEngine(0);
    withCalculationControl(control,()=>{
      const a=newPob({className:'Witch',level:1,saveXml:file});
      const cached=newPob({className:'Witch',level:1});
      assert.equal(cached.calculation_id,a.calculation_id);
      assert.equal(cached.cache_hit,true);
      const batch=runBatch({file,scenario:'imported',changesList:[{},{}],concurrency:1});
      assert.equal(batch.runs,1);
      assert.ok(![...batch.results.values()][0].error);
      assert.equal(control.used,3);
      // A partial architecture must retain its real reservations, never its whole old share.
      assert.throws(()=>journal.step('architecture:0',[20],()=>{
        runPob({input:fs.readFileSync(file),scenario:'imported'});
        throw Error('interrupted');
      }),/interrupted/);
      assert.throws(()=>runBatch({file,changesList:[{}]}),e=>e.stopped&&e.message==='calculation_limit');
    });
    assert.equal(currentCalculationControl(),undefined);
    const restored=generationCheckpoint(checkpoint,[{used:0}]);
    assert.equal(restored.engineUsed,4);
    assert.equal(restored.state.used[0],0);
    assert.equal(restored.step('architecture:0',[20],()=>assert.fail()),null);
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('stop/deadline latch before real adapters and no-progress preserves feasible Pareto progress', () => {
  let now=10,stop=false;
  const control=calculationControl({limit:10,now:()=>now,wallTimeMs:5,stopped:()=>stop});
  withCalculationControl(control,()=>{
    control.reserve([{variants:[{id:'a'},{id:'b'}]}]);
    assert.equal(control.used,3);
    assert.equal(control.timeout(100),5);
    now=15;
    assert.throws(()=>runPob({}),e=>e.stopped&&e.message==='wall_time_limit');
    now=10;
    assert.throws(()=>runBatch({changesList:[{}]}),/wall_time_limit/);
  });
  const stopping=calculationControl({limit:10,stopped:()=>stop});stop=true;
  withCalculationControl(stopping,()=>assert.throws(()=>newPob({className:'Witch'}),/stop_requested/));
  const bounded=calculationControl({limit:10});
  assert.throws(()=>bounded.reserve([{node_power:{max_dist:2}}]),/unbounded_node_power_omitted/);
  const progress={};
  const result=(boss_dps,ehp,weakest_max_hit)=>({status:'passed',metrics:{boss_dps,ehp,weakest_max_hit}});
  assert.equal(architectureProgress(progress,result(10,20,30),2),false);
  assert.equal(architectureProgress(progress,result(10,20,30),2),false);
  assert.equal(architectureProgress(progress,result(9,22,30),2),false); // real tradeoff
  assert.equal(progress.stale,0);
  assert.equal(architectureProgress(progress,{status:'rejected'},2),false);
  assert.equal(architectureProgress(progress,result(null,40,50),2),true);
  assert.equal(progress.front.length,2);
  // Not evaluated / errors leave the counter alone; the first passed result counts even with unknown metrics.
  const p2={};
  assert.equal(architectureProgress(p2,{status:'rejected'},2),false);
  assert.equal(architectureProgress(p2,{status:'not_evaluated'},2),false);
  assert.equal(architectureProgress(p2,{status:'error'},2),false);
  assert.equal(p2.stale,1);
  assert.equal(architectureProgress(p2,result(null,40,50),2),false);
  assert.equal(p2.stale,0);
  assert.equal(architectureProgress(p2,result(null,40,50),2),false);
  assert.equal(architectureProgress(p2,{status:'rejected'},2),true);
});
