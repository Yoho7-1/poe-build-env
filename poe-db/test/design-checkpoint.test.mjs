import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generationCheckpoint } from '../scripts/design-checkpoint.mjs';
import { assertSupportedCriteria, hardFilters } from '../scripts/design-blueprint.mjs';
const budget = max => ({used:0,max,left(){return Math.max(0,this.max-this.used);}});

test('generation resume keeps completed work, charges interrupted reservations and retains verified results on stop', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'poe-checkpoint-')),file=path.join(dir,'checkpoint.json');
  try {
    let b=budget(30),stop=false,j=generationCheckpoint(file,[b],{stopped:()=>stop});
    const raw=j.step('architecture:0',[10],()=>{b.used+=4;return {id:'a',status:'passed',metrics:{dps:10}};});
    raw.status='rejected';
    assert.throws(()=>j.step('architecture:1',[8],()=>{throw Error('crash');}),/crash/);
    b=budget(30);j=generationCheckpoint(file,[b],{stopped:()=>stop});
    assert.equal(b.used,12);
    assert.equal(j.step('architecture:0',[10],()=>assert.fail()).status,'passed');
    assert.equal(j.step('architecture:1',[8],()=>assert.fail()),null);
    assert.equal(b.used,12);
    assert.throws(()=>j.step('final:a',[3],()=>{b.used+=2;stop=true;return {id:'a',status:'passed',xml:'a.xml',calculation_id:'verified',metrics:{dps:9}};}),e=>e.stopped);
    const saved=JSON.parse(fs.readFileSync(file));
    assert.equal(saved.used[0],14);
    assert.equal(saved.best_verified[0].calculation_id,'verified');
    stop=false;j=generationCheckpoint(file,[budget(30)],{wallTimeMs:0});
    assert.throws(()=>j.boundary(),e=>e.stopped&&e.message==='wall_time_limit');
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
});

test('structured requirements reject unknown and insufficient metrics without inventing null preferences', () => {
  const request={minimum_requirements:{boss_dps:100,life:null},mandatory:{mana_sustained:true,resistances_capped:true},preferences:null,league:null};
  assertSupportedCriteria(request);
  const m={dps:1,boss_dps:null,mana_sustain:null,resists:{fire:75,cold:75,lightning:74}};
  const failures=hardFilters(m,request);
  assert.equal(failures.find(x=>x.code==='minimum_boss_dps').status,'unknown');
  assert.equal(failures.find(x=>x.code==='mandatory_mana_sustained').status,'unknown');
  assert.equal(failures.find(x=>x.code==='mandatory_resistance_lightning').status,'fail');
  assert.equal(hardFilters({...m,boss_dps:100,mana_sustain:0,resists:{fire:75,cold:75,lightning:75}},request).length,0);
  assert.throws(()=>assertSupportedCriteria({...request,minimum_requirements:{unmodelled:10}}),/Unsupported/);
  // Since package 25 a named league only constrains the quote market (delivery gate decides acquisition).
  assert.doesNotThrow(()=>assertSupportedCriteria({...request,league:'unverified'}));
  assert.equal(hardFilters({...m,buttons:null},{buttons:{max:2}}).find(x=>x.code==='buttons_limit').status,'unknown');
  assert.equal(hardFilters({...m,buttons:3},{buttons:{max:2}}).find(x=>x.code==='buttons_limit').status,'fail');
  assert.equal(request.preferences,null);
});

test('items evidence: author unparsed lines pass with a count, kit lines fail (S1 B)', async () => {
  const { evidenceChecks } = await import('../scripts/design-state.mjs');
  const seed = [{ slot: 'Belt', line: 'Unnerve on Hit' }];
  const items = (lines, authorItems) => evidenceChecks({ xml: '', run: { output: {}, unparsed_item_modifiers: lines }, scenario: 'sustained', context: { definition: null }, authorItems }).items;
  assert.equal(items(seed).status, 'fail');
  const author = items(seed, true);
  assert.equal(author.status, 'pass'); assert.equal(author.author_unparsed, 1); assert.equal(author.unparsed, 0);
  assert.equal(items(seed, seed).status, 'pass');
  assert.equal(items([...seed, { slot: 'Gloves', line: 'Maim on Hit' }], seed).status, 'fail');
});
