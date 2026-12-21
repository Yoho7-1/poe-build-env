import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ensureBaseline,snapshotModel,readVersion,learningStatus,activate,decideUpdate,scoreModel,compareGeneratorReports,criticalBuildWarnings,runtimeFingerprint,POLICY } from '../scripts/learning.mjs';
import { orderByModel } from '../scripts/model-order.mjs';
import { atomicJson } from '../scripts/workspace.mjs';
import {qualitySuiteHash,QUALITY_CASES} from '../scripts/model-quality.mjs';
import {trainingSplit,readTrainingCards} from '../scripts/corpus-learn.mjs';
import {validateValidationManifest} from '../scripts/learning.mjs';
import {createHash} from 'node:crypto';
const validReport=(sha,rows)=>({game:'poe1',patch:'3.30',scenario:'sustained',thresholds:{core:25,major:10,minor:2},contract:{input_sha256:sha,calculation_contract_sha256:'contract',engine_commit:'a41fec6c20f822a658ae5df1273e8c69d5969bac',scenario:'sustained'},baseline:{values:{dps:100},engine_warnings:[]},rows:rows.map(r=>({offense_loss_pct:30,...r}))});

test('held-out reservation excludes later exact and family aliases from a frozen training snapshot',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'poe-split-'));
 try{
  const card=(file,hash,signature)=>({identity:{file,pob_sha256:hash,level:95},features:{ascendancy:'Elementalist'},signature});
  const reserved=card('reserved.xml','reserved-hash','family');
  atomicJson(path.join(root,'research/lab/corpus/heldout/cards/reserved.json'),reserved);
  const cards=[card('exact.xml','reserved-hash','alias'),card('family.xml','new-hash','family'),card('clean.xml','clean-hash','clean')];
  for(const c of cards){atomicJson(path.join(root,'research/lab/cards',c.identity.file+'.json'),c);atomicJson(path.join(root,'research/lab/corpus/ablation',c.identity.file.replace('.xml','.json')),validReport(c.identity.pob_sha256,[{kind:'supports',label:'X',tier:'core'}]));}
  assert.equal(trainingSplit(cards,[reserved]).excluded.length,2);
  assert.equal(readTrainingCards(path.join(root,'research/lab/cards')).length,1);
  const v=snapshotModel(root);assert.equal(v.model.rows,1);assert.deepEqual(v.training_hashes,['clean-hash']);assert.deepEqual(v.training_signatures,['clean']);assert.equal(v.provenance.split.excluded.length,2);
  assert(fs.existsSync(path.join(root,'research/lab/corpus/ablation/exact.json')));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('validation preflight preserves canonical XML hashes and rejects late overlap or changed source',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'poe-validation-'));
 try{
  const xml='<PathOfBuilding><Build level="95"/></PathOfBuilding>',hash=createHash('sha256').update(xml).digest('hex');
  const manifest={builds:[{file:'one.xml',sha256:hash,signature:'family'},{file:'two.xml',sha256:'other',signature:'late'}]};
  fs.writeFileSync(path.join(dir,'one.xml'),xml+'\n');
  const cards=[{identity:{pob_sha256:hash},signature:'family'},{identity:{pob_sha256:'other'},signature:'late'}];
  const models=[{training_hashes:[],training_signatures:['late']}];
  assert.throws(()=>validateValidationManifest(manifest,cards,models,dir),/overlaps training: two/);
  manifest.builds.pop();models[0].training_signatures=[];
  assert.equal(validateValidationManifest(manifest,cards,models,dir).builds,1);
  fs.writeFileSync(path.join(dir,'one.xml'),'<PathOfBuilding><Build level="96"/></PathOfBuilding>');
  assert.throws(()=>validateValidationManifest(manifest,cards,models,dir),/checksum changed/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

const score=(accuracy=.6)=>({builds:10,components:150,accuracy,macro_f1:accuracy,by_kind:{supports:{n:30,accuracy}}});
const goodPairs=()=>({quality:{passed:true,tests_sha256:qualitySuiteHash(),checks:Object.fromEntries(QUALITY_CASES.map(k=>[k,true]))},pairs:POLICY.generator_ascendancies.map(ascendancy=>({ascendancy,status:'same'}))});
test('learning gates reject regressions and unknown results, require improvement and adequate validation',()=>{
  assert.equal(decideUpdate({baseline:score(),candidate:score(.7)},{...goodPairs(),quality:null}).decision,'insufficient_data');
  assert.equal(decideUpdate({baseline:score(),candidate:score(.7)},goodPairs()).decision,'accepted');
  assert.equal(decideUpdate({baseline:score(),candidate:score()},goodPairs()).decision,'unchanged');
  assert.equal(decideUpdate({baseline:score(),candidate:score(.5)},goodPairs()).decision,'rejected');
  assert.equal(decideUpdate({baseline:score(),candidate:{...score(.7),builds:2}},goodPairs()).decision,'insufficient_data');
  const missing=goodPairs();missing.pairs[0].status='unknown';assert.equal(decideUpdate({baseline:score(),candidate:score(.7)},missing).decision,'insufficient_data');
  const bad=goodPairs();bad.pairs[0].status='regressed';assert.equal(decideUpdate({baseline:score(),candidate:score(.7)},bad).decision,'rejected');
});
test('learning version lifecycle freezes baseline, rejects unapproved activation, accepts evaluated model and rolls back',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'poe-learning-'));
  try{
    const baseline=ensureBaseline(root);assert.equal(readVersion(baseline,root).model.rows,0);
    const card={identity:{level:95,file:'test.xml',pob_sha256:'hash'},signature:'sig',features:{ascendancy:'Elementalist'},foundation:{schema:1}};
    atomicJson(path.join(root,'research/lab/cards/test.json'),card);
    atomicJson(path.join(root,'research/lab/corpus/ablation/test.json'),validReport('hash',[{kind:'supports',label:'Support X',tier:'core',offense_loss_pct:30}]));
    const candidate=snapshotModel(root);assert.equal(candidate.model.rows,1);assert.equal(readVersion(baseline,root).model.rows,0);
    assert.throws(()=>activate(candidate.id,{root,expected:baseline}));
    atomicJson(path.join(root,'research/lab/learning/evaluations',candidate.id+'.json'),{baseline,candidate:candidate.id,model_sha256:candidate.model_sha256,code_sha256:candidate.provenance.code_sha256,runtime_sha256:runtimeFingerprint(),decision:'accepted',validation:{baseline:score(),candidate:score(.7)},generator:goodPairs()});
    activate(candidate.id,{root,expected:baseline});assert.equal(learningStatus(root).active.id,candidate.id);
    assert.throws(()=>activate(baseline,{root,expected:baseline,rollback:true}),/conflict/);
    activate(baseline,{root,expected:candidate.id,rollback:true});assert.equal(learningStatus(root).active.id,baseline);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('model ordering reserves exploration and scoring uses exactly the supplied frozen model',()=>{
  const pool=Array.from({length:10},(_,i)=>({kind:'supports',label:'S'+i}));
  const model={min_support:1,keys:{supports:{mode:'minor',n:10,builds:10},'support:S9':{mode:'core',n:3,builds:3}}};
  const ordered=orderByModel(pool,c=>c,{limit:10,version:{model}});assert.equal(ordered[0].label,'S9');assert.equal(new Set(ordered).size,10);
  const result=scoreModel(model,[{file:'heldout',rows:[{kind:'supports',label:'S9',tier:'core'}]}]);assert.equal(result.accuracy,1);
});

test('generator acceptance checks actual defence, resources and finite elemental resistances',()=>{
  const make=metrics=>({prototypes:[{status:'passed',metrics:{boss_dps:100,weakest_max_hit:100,ehp:100,mana_sustain:10,resists:{fire:75,cold:75,lightning:75},...metrics}}],calculations:{used:400,budget:400}});
  assert.equal(compareGeneratorReports('Elementalist',make({}),make({boss_dps:102})).status,'improved');
  assert.equal(compareGeneratorReports('Elementalist',make({}),make({ehp:98})).status,'regressed');
  assert.equal(compareGeneratorReports('Elementalist',make({}),make({mana_sustain:-1})).status,'regressed');
  assert.equal(compareGeneratorReports('Elementalist',make({}),make({resists:{fire:75,cold:75}})).status,'regressed');
  assert.equal(compareGeneratorReports('Elementalist',{prototypes:[]}, {prototypes:[]}).status,'unknown');
});

test('invalid socket/attribute warnings are excluded, harmless missing anoint is retained',()=>{
  assert.equal(criticalBuildWarnings(['You do not meet the Strength requirement of Steelskin','You have too many gems in your Weapon 1 slot','You have eligible items missing an anoint: Amulet']).length,2);
});

test('validation scoring consumes frozen pre-test predictions and refuses missing predictions',()=>{
  const model={min_support:1,keys:{supports:{mode:'core',n:4,builds:4}}};
  const cases=[{file:'independent',rows:[{id:'s1',kind:'supports',label:'X',tier:'core'}],predictions:{baseline:{s1:'minor'}}}];
  assert.equal(scoreModel(model,cases,{side:'baseline'}).accuracy,0);
  assert.throws(()=>scoreModel(model,cases,{side:'candidate'}),/Missing frozen prediction/);
});
