import test from 'node:test';
import assert from 'node:assert/strict';
import {trainContextualTier} from '../scripts/contextual-tier.mjs';
import {predictTier} from '../scripts/corpus-learn.mjs';
import {reportEligibility,groupedManifest} from '../scripts/learning-data.mjs';
const row=(build,skill,tier)=>({build,family:build,kind:'supports',label:'X',tier,context:{main_skill:skill}});
test('context separates opposite removal effects and probabilities sum to one',()=>{
  const rows=Array.from({length:40},(_,i)=>row(`a${i}`,'A','core')).concat(Array.from({length:40},(_,i)=>row(`b${i}`,'B','negligible')));
  const m=trainContextualTier(rows),a=predictTier(m,row('new','A')),b=predictTier(m,row('new','B'));
  assert.equal(a.tier,'core');assert.equal(b.tier,'negligible');assert.ok(a.expected_weight>b.expected_weight);
  assert.ok(Math.abs(Object.values(a.probabilities).reduce((a,b)=>a+b)-1)<1e-12);
  const repeated=trainContextualTier([...rows,...Array.from({length:500},()=>row('a0','A','core'))]);
  assert.ok(Math.abs(predictTier(repeated,row('new','A')).confidence-a.confidence)<1e-10);
  assert.equal(predictTier(m,{kind:'unknown'}).ood,true);
});
test('eligibility retains reasons for invalid provenance, errors and engine mismatch',()=>{
  const r={game:'poe1',patch:'3.30',scenario:'sustained',thresholds:{core:25,major:10,minor:2},contract:{input_sha256:'a',calculation_contract_sha256:'c',engine_commit:'e',scenario:'sustained'},baseline:{values:{dps:100},engine_warnings:[]},rows:[{tier:'core',offense_loss_pct:30}]};
  assert.equal(reportEligibility(r,{identity:{pob_sha256:'a'}},{engineCommit:'e'}).eligible,true);
  const bad=reportEligibility({...r,rows:[{tier:'error',error:'unknown'}],baseline:{...r.baseline,engine_warnings:['You have too many gems in your Helmet slot']}},{identity:{pob_sha256:'b'}},{engineCommit:'other'});
  assert.ok(bad.reasons.includes('source_identity_unknown_or_mismatch'));assert.ok(bad.reasons.includes('incomplete_or_error'));assert.ok(bad.reasons.includes('invalid_baseline_warning'));assert.ok(bad.reasons.includes('engine_mismatch'));
});
test('family split ignores row order and holds all variants together',()=>{
  const rows=[{family:'A',build:'a'},{family:'A',build:'b'},{family:'B',build:'c'}];
  assert.deepEqual(groupedManifest(rows),groupedManifest([...rows].reverse()));
  assert.equal(Object.keys(groupedManifest(rows).assignments).length,2);
});

import {describeProbeCandidate} from '../scripts/analysis-candidates.mjs';
import {componentKeys} from '../scripts/corpus-learn.mjs';
test('candidate descriptors reach exact unique and anoint node keys',()=>{
 assert.equal(componentKeys(describeProbeCandidate({label:'Wrong display variant in slot',generated:{kind:'uniques',name:'Mageblood',slot:'Belt'}}))[0],'unique:Mageblood');
 assert.equal(componentKeys(describeProbeCandidate({generated:{kind:'anoints',notable:'Charisma'}}))[0],'node:Charisma');
});
