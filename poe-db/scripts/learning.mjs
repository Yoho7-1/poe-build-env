import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { projectRoot, dbRoot, readJson, atomicJson, hashFile, flags } from './workspace.mjs';
import { readCards, readTrainingCards, trainingSplit, qualityFilter, trainTierModel, predictTier } from './corpus-learn.mjs';
import { learningDirectory } from './model-order.mjs';
import {runQualitySuite,hasQualityProof} from './model-quality.mjs';
import {decodeBuild} from './pob.mjs';
import {trainContextualTier} from './contextual-tier.mjs';
import {evidenceDataset} from './learning-data.mjs';

// Acceptance policy. Schema 4 (09.12.2026, SYSTEM-ROADMAP 7b): stratified seeded validation components, paired
// per-kind regression test tolerant to small n, symmetric generator constraint check, generator in the delivery
// protocol. Reports of earlier schemas keep their own rules when re-checked (policyRules); see LEGACY_POLICY_V3.
export const POLICY = Object.freeze({ schema:4, validation_builds:10, validation_components_per_kind:3,
  validation_selection:Object.freeze({method:'stratified_seeded',seed:'poe-learning-validation-1',strata:'per kind: tree node type (keystone/notable/mastery/ascendancy), item rarity, config value type; strata and members ordered by sha256(seed|build|key), round-robin over strata'}),
  min_components:100,
  kind_regression:Object.freeze({method:'paired_sign_test',alpha:0.05,min_effect:0.05,note:'Regression of a kind only when the candidate loses significantly more paired components than it wins (one-sided exact sign test on discordant pairs) and the net loss is at least min_effect of the kind'}),
  generator_ascendancies:['Juggernaut','Elementalist','Necromancer','Deadeye'], generator_skills:{Juggernaut:'Ground Slam',Elementalist:'Fireball',Necromancer:'Summon Raging Spirit',Deadeye:'Barrage'}, generator_calculations:400, generator_screen:6, generator_limit:1,
  generator_protocol:Object.freeze({seed:'both',joint_search:true,novelty:false,concurrency:1,note:'Delivery defaults of design generate (corpus seeds and scratch, joint search on); novelty off because it is a corpus-dependent axis; concurrency 1 inside a run keeps each run deterministic, runs execute in parallel'}),
  generator_constraints:'symmetric',
  keep_ratio:1, improvement_ratio:1.01, exploration_fraction:0.2 });
export const LEGACY_POLICY_V3 = Object.freeze({ schema:3, validation_builds:10, validation_components_per_kind:3, min_components:100, max_kind_regression:0,
  generator_ascendancies:['Juggernaut','Elementalist','Necromancer','Deadeye'], generator_skills:POLICY.generator_skills, generator_calculations:400, generator_screen:6, generator_limit:1,
  keep_ratio:1, improvement_ratio:1.01, exploration_fraction:0.2 });
// Rules a stored report was decided with: its own policy when it has the schema-4 fields, otherwise the schema-3 rules.
export const policyRules = policy => policy?.schema>=4&&policy.kind_regression?policy:{...LEGACY_POLICY_V3,...(policy??{}),schema:policy?.schema??3};
// When the UI evaluates a new candidate: only after enough new eligible families since the last evaluation.
export const EVALUATION_TRIGGER = Object.freeze({ schema:1, min_new_families:5, env:'POE_EVAL_MIN_NEW_FAMILIES' });
export const criticalBuildWarnings = warnings => (warnings??[]).filter(w=>/do not meet|too many gems|not enough sockets|main skill.*disabled/i.test(typeof w==='string'?w:w.detail??w.code??''));
const metadataCache=new Map();
function versionMetadata(file){const st=fs.statSync(file),key=st.mtimeMs+':'+st.size,old=metadataCache.get(file);if(old?.key===key)return old.value;const v=readJson(file),value={id:v.id,created_at:v.created_at,builds:v.model.builds,components:v.model.rows,keys:Object.keys(v.model.keys).length,dataset_sha256:v.dataset_sha256};metadataCache.set(file,{key,value});return value;}
const digest = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function runtimeFingerprint() {
  const data=fs.readdirSync(path.join(dbRoot,'data')).filter(f=>/\.sqlite(?:-wal)?$/.test(f)).sort().map(f=>[f,hashFile(path.join(dbRoot,'data',f))]);
  const code=['scripts','ui'].flatMap(dir=>fs.readdirSync(path.join(dbRoot,dir)).filter(f=>/\.(mjs|js|lua|ps1)$/.test(f)).sort().map(f=>[`${dir}/${f}`,hashFile(path.join(dbRoot,dir,f))]));
  return digest({data,code,environment:readJson(path.join(dbRoot,'environment.lock.json'))});
}
export const versionFile = (id,root=projectRoot) => { if(!/^[a-f0-9]{24}$/.test(id))throw new Error('Invalid model version id');return path.join(learningDirectory(root),'versions',`${id}.json`); };
export function readVersion(id,root=projectRoot) { const v=readJson(versionFile(id,root));if(v.id!==id||digest(v.model)!==v.model_sha256)throw new Error('Model checksum mismatch');return v; }
export function learningStatus(root=projectRoot) {
  const dir=learningDirectory(root),p=path.join(dir,'active.json');
  const active=fs.existsSync(p)?readJson(p):null;
  const versions=fs.existsSync(path.join(dir,'versions'))?fs.readdirSync(path.join(dir,'versions')).filter(f=>/^[a-f0-9]{24}\.json$/.test(f)).map(f=>versionMetadata(path.join(dir,'versions',f))):[];
  const evalDir=path.join(dir,'evaluations');
  const evaluations=fs.existsSync(evalDir)?fs.readdirSync(evalDir).filter(f=>/^[a-f0-9]{24}\.json$/.test(f)).map(f=>{const e=readJson(path.join(evalDir,f));return {id:f.slice(0,-5),baseline:e.baseline,candidate:e.candidate,decision:e.decision,at:e.at,policy_schema:e.policy?.schema};}).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,10):[];
  return {active,versions:versions.sort((a,b)=>b.created_at.localeCompare(a.created_at)),evaluations,policy:POLICY};
}
// Code hash recorded in a model version (provenance.code_sha256) and re-checked by activate: scripts (.mjs/.lua/.ps1)
// and ui (.mjs/.js). Same files and digest as before; activate no longer rebuilds a snapshot to get it.
export function codeFingerprint(){
  const code=fs.readdirSync(path.join(dbRoot,'scripts')).filter(f=>/\.(mjs|lua|ps1)$/.test(f)).sort().map(f=>[f,hashFile(path.join(dbRoot,'scripts',f))]);
  for(const f of fs.readdirSync(path.join(dbRoot,'ui')).filter(f=>/\.(mjs|js)$/.test(f)).sort())code.push(['ui/'+f,hashFile(path.join(dbRoot,'ui',f))]);
  return digest(code);
}
export function snapshotModel(root=projectRoot,{contextual=false}={}) {
  const trainingDir=path.join(root,'research/lab/cards'),reserved=readCards(path.join(root,'research/lab/corpus/heldout/cards'));
  const split=trainingSplit(readCards(trainingDir),reserved);
  const quality=qualityFilter(split.keep,{allowSimilar:true});
  const directory=path.join(root,'research/lab/corpus/ablation');
  const reports=fs.existsSync(directory)?fs.readdirSync(directory).filter(f=>f.endsWith('.json')&&quality.keep.has(f.slice(0,-5))).sort().map(f=>({file:`research/lab/corpus/ablation/${f}`,sha256:hashFile(path.join(directory,f))})):[];
  const cards=readTrainingCards(trainingDir).filter(c=>quality.keep.has(path.basename(c.identity.file,'.xml')));
  const evidence=evidenceDataset({norm_cards:cards,provenance:{reports,environment:readJson(path.join(dbRoot,'environment.lock.json'))}},{root});
  const rows=evidence.rows;
  if(contextual&&!rows.length)throw new Error('No eligible removal evidence');
  const model=contextual?trainContextualTier(rows):trainTierModel(rows);
  const provenance={environment:readJson(path.join(dbRoot,'environment.lock.json')),code_sha256:codeFingerprint(),norms_sha256:digest(cards),reports,signatures:cards.map(c=>c.signature).sort(),split:{schema:1,reserved:reserved.map(c=>({sha256:c.identity.pob_sha256,signature:c.signature})),excluded:split.excluded}};
  const dataset_sha256=digest(reports),id=digest({dataset_sha256,provenance,model,policy:POLICY}).slice(0,24);
  const v={schema:1,id,created_at:new Date().toISOString(),dataset_sha256,model_sha256:digest(model),model,provenance,
    norm_cards:cards, training_hashes:[...new Set(rows.map(r=>r.build))].sort(),training_signatures:[...new Set(cards.map(c=>c.signature))].sort(),policy:POLICY};
  if(evidence)v.eligibility={schema:1,task:'removal',manifest:evidence.manifest};
  const file=versionFile(id,root);if(!fs.existsSync(file))atomicJson(file,v);
  return v;
}
// Append-only activation history. Each entry names how the version earned activation (basis);
// rollback to an older version requires that recorded basis, never a bare id.
const historyFile=root=>path.join(learningDirectory(root),'activation-history.json');
export function activationHistory(root=projectRoot){
  const f=historyFile(root);if(fs.existsSync(f))return readJson(f).entries;
  const p=path.join(learningDirectory(root),'active.json');if(!fs.existsSync(p))return [];
  // Legacy pointer without history: only the current and previous ids are known.
  const a=readJson(p);return [...(a.previous?[{id:a.previous,revision:a.revision-1,basis:null,legacy:true}]:[]),{id:a.id,revision:a.revision,at:a.at,reason:a.reason,basis:a.previous==null&&a.reason==='Initial frozen baseline'?{kind:'initial_baseline'}:null,legacy:true}];
}
function appendHistory(root,pointer,basis){
  const entries=fs.existsSync(historyFile(root))?activationHistory(root):activationHistory(root).filter(e=>e.revision<pointer.revision);
  atomicJson(historyFile(root),{schema:1,entries:[...entries,{id:pointer.id,previous:pointer.previous,revision:pointer.revision,at:pointer.at,reason:pointer.reason,basis}]});
}
// The acceptance a version once passed: a recorded accepted evaluation for exactly this model, or the initial baseline.
export function acceptanceBasis(id,root=projectRoot){
  const v=readVersion(id,root),f=path.join(learningDirectory(root),'evaluations',`${id}.json`);
  if(fs.existsSync(f)){const e=readJson(f);if(e.decision==='accepted'&&e.candidate===id&&e.model_sha256===v.model_sha256)return {kind:'accepted_evaluation',evaluation_sha256:hashFile(f),baseline:e.baseline,at:e.at};}
  if(activationHistory(root).some(e=>e.id===id&&e.basis?.kind==='initial_baseline'))return {kind:'initial_baseline'};
  return null;
}
export function ensureBaseline(root=projectRoot) {
  const s=learningStatus(root);if(s.active){readVersion(s.active.id,root);return s.active.id;}
  const v=snapshotModel(root),pointer={id:v.id,previous:null,revision:1,reason:'Initial frozen baseline',at:new Date().toISOString()};
  atomicJson(path.join(learningDirectory(root),'active.json'),pointer);appendHistory(root,pointer,{kind:'initial_baseline'});return v.id;
}
// Rollback to any earlier active version that has a recorded acceptance basis. Same lock and revision check as activate.
export function rollbackTo(id,{expected,root=projectRoot}={}){return activate(id,{expected,root,rollback:true,to:true});}
export function activate(id,{expected,root=projectRoot,rollback=false,to=false}={}) {
  const dir=learningDirectory(root),lock=path.join(dir,'.activation-lock');fs.mkdirSync(dir,{recursive:true});const fd=fs.openSync(lock,'wx');
  try{
    const s=learningStatus(root),current=s.active;
    if(!current)throw new Error('No active model: create a baseline first');
    if(current.id!==expected)throw new Error('Revision conflict: active model changed during evaluation');
    const v=readVersion(id,root);let basis;
    if(rollback&&to){
      if(id===current.id)throw new Error('Rollback target is already active');
      if(!activationHistory(root).some(e=>e.id===id))throw new Error('Rollback target was never active');
      basis=acceptanceBasis(id,root);if(!basis)throw new Error('Rollback target has no recorded acceptance');
      basis={...basis,via:'rollback'};
    }
    else if(rollback){if(current.previous!==id)throw new Error('Rollback target must be the previous active model');basis={...(acceptanceBasis(id,root)??{kind:'previous_active'}),via:'rollback'};}
    else {
      const report=readJson(path.join(dir,'evaluations',`${id}.json`));
      if(report.decision!=='accepted'||decideUpdate(report.validation,report.generator,policyRules(report.policy)).decision!=='accepted'||report.baseline!==expected||report.candidate!==id||report.model_sha256!==v.model_sha256)throw new Error('Candidate has no matching accepted evaluation');
      const currentCode=codeFingerprint();
      if(report.code_sha256!==currentCode)throw new Error('Code changed after evaluation: re-evaluation required');
      if(report.runtime_sha256!==runtimeFingerprint())throw new Error('Runtime/data changed after evaluation: re-evaluation required');
      basis={kind:'accepted_evaluation',evaluation_sha256:hashFile(path.join(dir,'evaluations',`${id}.json`)),baseline:report.baseline,at:report.at};
    }
    const pointer={id,previous:current.id,revision:current.revision+1,at:new Date().toISOString(),reason:rollback?'User rollback':'Passed frozen acceptance policy'};
    // History first: a crash between the two writes leaves an extra entry, never an unrecorded activation.
    appendHistory(root,pointer,basis);
    atomicJson(path.join(dir,'active.json'),pointer);
    // Compatibility export; consumers of search use the immutable active version.
    atomicJson(path.join(root,'research/lab/corpus/tier-model.json'),v.model);
    return pointer;
  }finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}
export function scoreModel(model,cases,{side=null}={}) {
  const groups=new Map(),perBuild=[];
  for(const c of cases){const row=[];for(const r of c.rows.filter(r=>!r.error&&r.tier!=='error')){
    const predicted=side?c.predictions?.[side]?.[r.id]:predictTier(model,r).tier;
    if(predicted==null)throw new Error('Missing frozen prediction');
    const cell={truth:r.tier,predicted,kind:r.kind,exact:predicted===r.tier};row.push(cell);if(!groups.has(r.kind))groups.set(r.kind,[]);groups.get(r.kind).push(cell);
  }perBuild.push({file:c.file,n:row.length,accuracy:row.length?row.filter(x=>x.exact).length/row.length:null});}
  const all=[...groups.values()].flat(),tiers=['core','major','minor','negligible','removal_improves'];
  const accuracy=rows=>rows.length?rows.filter(x=>x.exact).length/rows.length:null;
  const f1=tiers.filter(t=>all.some(x=>x.truth===t)).map(t=>{const tp=all.filter(x=>x.truth===t&&x.predicted===t).length,fp=all.filter(x=>x.truth!==t&&x.predicted===t).length,fn=all.filter(x=>x.truth===t&&x.predicted!==t).length;return 2*tp/(2*tp+fp+fn||1);});
  return {components:all.length,builds:cases.length,accuracy:accuracy(all),macro_f1:f1.length?f1.reduce((a,b)=>a+b)/f1.length:null,by_kind:Object.fromEntries([...groups].map(([k,v])=>[k,{n:v.length,accuracy:accuracy(v)}])),per_build:perBuild};
}
// Paired per-kind counts on the same components: baseline_only = baseline right, candidate wrong; candidate_only the
// reverse. Reports without stored pairs (older schemas) get the least favourable pairing from the accuracies.
export function pairedByKind(cases){
  const out={};
  for(const c of cases)for(const r of c.rows.filter(r=>!r.error&&r.tier!=='error')){
    const a=c.predictions?.baseline?.[r.id],b=c.predictions?.candidate?.[r.id];if(a==null||b==null)throw new Error('Missing frozen prediction');
    const k=out[r.kind]??={n:0,baseline_only:0,candidate_only:0};k.n++;if(a===r.tier&&b!==r.tier)k.baseline_only++;if(b===r.tier&&a!==r.tier)k.candidate_only++;
  }
  return out;
}
function pairedKind(validation,kind){
  const p=validation.paired?.[kind];if(p)return p;
  const a=validation.baseline.by_kind[kind],b=validation.candidate.by_kind[kind],n=a?.n??0;
  if(b==null||b.accuracy==null)return {n,baseline_only:n,candidate_only:0};
  return {n,baseline_only:Math.max(0,Math.round((a.accuracy-b.accuracy)*n)),candidate_only:0};
}
// One-sided exact sign test: P(X >= losses) for X ~ Binomial(losses + wins, 1/2). 1 when there are no discordant pairs.
export function signTestP(losses,wins){
  const n=losses+wins;if(!n)return 1;
  let logC=0,p=0;const lc=[0];for(let k=1;k<=n;k++){logC+=Math.log(n-k+1)-Math.log(k);lc.push(logC);}
  for(let k=losses;k<=n;k++)p+=Math.exp(lc[k]-n*Math.LN2);
  return Math.min(1,p);
}
export function decideUpdate(validation,generator,policy=POLICY) {
  const reasons=[];
  if(!hasQualityProof(generator.quality))return {decision:'insufficient_data',reasons:['Нет успешного обязательного регрессионного контроля дерева, Masteries, предметов, links и Jewels/Clusters']};
  if(validation.candidate.builds<policy.validation_builds||validation.candidate.components<policy.min_components)return {decision:'insufficient_data',reasons:['Недостаточно независимых проверочных билдов или компонентов']};
  for(const key of ['accuracy','macro_f1'])if(validation.candidate[key]==null||validation.baseline[key]==null||validation.candidate[key]+1e-9<validation.baseline[key])reasons.push(`Метрика ${key} ухудшилась или неизвестна`);
  if(policy.kind_regression){
    for(const kind of Object.keys(validation.baseline.by_kind)){
      const p=pairedKind(validation,kind),r=policy.kind_regression,pValue=signTestP(p.baseline_only,p.candidate_only),effect=p.n?(p.baseline_only-p.candidate_only)/p.n:0;
      if(p.n&&effect>=r.min_effect&&pValue<r.alpha)reasons.push(`Снизилась точность для ${kind}: −${p.baseline_only} / +${p.candidate_only} из ${p.n} (p=${pValue.toFixed(3)})`);
    }
  }
  else for(const [kind,v]of Object.entries(validation.baseline.by_kind))if(v.n>=10&&((validation.candidate.by_kind[kind]?.accuracy??-1)<v.accuracy-policy.max_kind_regression))reasons.push(`Снизилась точность для ${kind}`);
  if(generator.pairs.length!==policy.generator_ascendancies.length||new Set(generator.pairs.map(p=>p.ascendancy)).size!==policy.generator_ascendancies.length||generator.pairs.some(p=>!policy.generator_ascendancies.includes(p.ascendancy))||generator.pairs.some(p=>p.status==='unknown'))return {decision:reasons.length?'rejected':'insufficient_data',reasons:[...reasons,'Сравнение генератора неполно или нет корректного эталонного билда']};
  for(const p of generator.pairs)if(p.status==='regressed')reasons.push(`Ухудшение генератора: ${p.ascendancy}`);
  if(reasons.length)return {decision:'rejected',reasons};
  const improved=validation.candidate.accuracy>validation.baseline.accuracy+1e-9||validation.candidate.macro_f1>validation.baseline.macro_f1+1e-9||generator.pairs.some(p=>p.status==='improved');
  return {decision:improved?'accepted':'unchanged',reasons:[improved?'Проверки прогнозов и генератора пройдены без регрессий':'Измеримого улучшения нет; сохранена активная модель']};
}
// Preflight the entire frozen set before computing any truth; do not silently replace sources.
export function validateValidationManifest(manifest,cards,models,directory){
  const hashes=new Set(),signatures=new Set();
  for(const c of manifest.builds){
    if(hashes.has(c.sha256)||signatures.has(c.signature))throw Error('Duplicate validation hash or family');
    hashes.add(c.sha256);signatures.add(c.signature);
    if(!cards.some(h=>h.identity.pob_sha256===c.sha256&&h.signature===c.signature))throw Error('Validation card missing or changed: '+c.file);
    if(models.some(v=>v.training_hashes.includes(c.sha256)||v.training_signatures.includes(c.signature)))throw Error('Validation manifest overlaps training: '+c.file);
    if(path.basename(c.file)!==c.file)throw Error('Invalid validation filename');
    const file=path.join(directory,c.file);
    if(!fs.existsSync(file))throw Error('Validation XML missing: '+c.file);
    const canonical=decodeBuild(fs.readFileSync(file)).xml;
    if(createHash('sha256').update(canonical).digest('hex')!==c.sha256)throw Error('Validation XML checksum changed: '+c.file);
  }
  return {builds:manifest.builds.length,manifest_sha256:digest(manifest)};
}
// Validation components of one build: per kind, structural strata (tree node type, item rarity, config value type);
// strata and their members are ordered by sha256(seed|build|key) and taken round-robin, so every stratum present gets
// a share before any stratum gets a second one. Independent of either model; deterministic for a seed and a build.
export const componentStratum=c=>c.kind==='tree'?(c.target?.ascendancy?'ascendancy':c.target?.type??'node'):c.kind==='items'?String(c.target?.rarity??'unknown').toLowerCase():c.kind==='config'?typeof c.target?.value:c.kind;
export function selectValidationComponents(components,{seed=POLICY.validation_selection.seed,build='',perKind=POLICY.validation_components_per_kind,kinds=['supports','skills','items','tree','config']}={}){
  const h=v=>createHash('sha256').update(seed+'|'+build+'|'+v).digest('hex');
  const ids=[];
  for(const kind of kinds){
    const strata=new Map();
    for(const c of components.filter(c=>c.kind===kind)){const k=componentStratum(c);if(!strata.has(k))strata.set(k,[]);strata.get(k).push(c);}
    const ordered=[...strata].sort((x,y)=>h(kind+'#'+x[0]).localeCompare(h(kind+'#'+y[0]))).map(([,list])=>list.sort((x,y)=>h(x.id).localeCompare(h(y.id))));
    const picked=[];for(let round=0;picked.length<perKind&&ordered.some(l=>l.length>round);round++)for(const l of ordered)if(l[round]&&picked.length<perKind)picked.push(l[round].id);
    ids.push(...picked);
  }
  return ids;
}
const validationOnly=(plan,sha,policy)=>policy.validation_selection?selectValidationComponents(plan.components,{seed:policy.validation_selection.seed,build:sha,perKind:policy.validation_components_per_kind})
  :['supports','skills','items','tree','config'].flatMap(kind=>plan.components.filter(x=>x.kind===kind).sort((x,y)=>x.id.localeCompare(y.id)).slice(0,policy.validation_components_per_kind).map(x=>x.id));
// Generator request of an evaluation run: the delivery protocol (policy.generator_protocol) or, for schema 3, the
// former stable protocol (seed none, no joint search).
export function generatorRun(ascendancy,policy=POLICY){
  const proto=policy.generator_protocol??{seed:'none',joint_search:false,novelty:false,concurrency:1};
  const request={schema:'poe-design-request/1',classes:[{ascendancy}],themes:[],avoid_themes:[],level:95,map_tier:16,assumptions:['Frozen neutral learning comparison; no personal profile or budget'],...(proto.joint_search?{}:{joint_search:false})};
  return {request,skill:policy.generator_skills[ascendancy],args:{request,limit:policy.generator_limit,screen:policy.generator_screen,budgetCalcs:policy.generator_calculations,concurrency:proto.concurrency,lab:false,seed:proto.seed,novelty:proto.novelty}};
}
export async function evaluateCandidate(id,{root=projectRoot,notify=()=>{},force=false,budget=null,runJob=null}={}) {
  const baseline=ensureBaseline(root),a=readVersion(baseline,root),b=readVersion(id,root);
  const runtime_sha256=runtimeFingerprint();
  const dir=path.join(learningDirectory(root),'evaluations');fs.mkdirSync(dir,{recursive:true});
  if(!force&&a.model_sha256===b.model_sha256)return {baseline,candidate:id,decision:'unchanged',reasons:['Данные и прогнозы модели не изменились']};
  const {analyzeAblation}=await import('./analysis-ablation.mjs');
  const jobs=await import('./learning-jobs.mjs');
  const run=runJob??jobs.runJob,limits=budget??jobs.ablationBudget();
  const heldout=readCards(path.join(root,'research/lab/corpus/heldout/cards')).filter(c=>!criticalBuildWarnings(c.quality?.engine_warnings).length);
  const manifestFile=path.join(learningDirectory(root),'validation-manifest-v2.json');
  let manifest;
  if(fs.existsSync(manifestFile))manifest=readJson(manifestFile);
  else {
    const sorted=heldout.filter(c=>![a,b].some(v=>v.training_hashes.includes(c.identity.pob_sha256)||v.training_signatures.includes(c.signature))).sort((x,y)=>(x.features.ascendancy+'|'+x.identity.file).localeCompare(y.features.ascendancy+'|'+y.identity.file));
    const chosen=[],seen=new Set(),signatures=new Set(),hashes=new Set();for(const c of sorted){if(seen.has(c.features.ascendancy)||signatures.has(c.signature)||hashes.has(c.identity.pob_sha256))continue;signatures.add(c.signature);hashes.add(c.identity.pob_sha256);chosen.push(c);seen.add(c.features.ascendancy);if(chosen.length===POLICY.validation_builds)break;}
    for(const c of sorted)if(chosen.length<POLICY.validation_builds&&!signatures.has(c.signature)&&!hashes.has(c.identity.pob_sha256)){chosen.push(c);signatures.add(c.signature);hashes.add(c.identity.pob_sha256);}
    manifest={schema:1,policy:POLICY,created_at:new Date().toISOString(),reuse:'Fixed validation set, not an untouched final test',builds:chosen.map(c=>({file:path.basename(c.identity.file),sha256:c.identity.pob_sha256,signature:c.signature}))};atomicJson(manifestFile,manifest);
  }
  const preflight=validateValidationManifest(manifest,heldout,[a,b],path.join(root,'research/lab/corpus/heldout/xml'));
  atomicJson(path.join(dir,id+'.preflight.json'),{...preflight,baseline:a.id,candidate:b.id,runtime_sha256,made_at:new Date().toISOString(),scope:'Fixed reused validation; no independent final-test claim'});
  // Phase 1 (serial, cheap): plan and frozen predictions of every build are written before any truth is computed.
  const planned=[];
  for(const c of manifest.builds){
    const file=path.join(root,'research/lab/corpus/heldout/xml',c.file);
    if(!fs.existsSync(file))continue;
    notify('Validation plan: '+c.file);
    const card=heldout.find(h=>h.identity.pob_sha256===c.sha256),group=card.skills?.main_selection?.chosen_group??card.skills?.main_selection?.chosen;
    const base=group?{selection:{main_socket_group:group}}:{};
    const plan=analyzeAblation({file,scenario:'sustained',plan:true,base});
    const only=validationOnly(plan,c.sha256,POLICY);
    if(!only.length)continue;
    const selected=plan.components.filter(c=>only.includes(c.id));
    const predictions={baseline:Object.fromEntries(selected.map(c=>[c.id,predictTier(a.model,{...c,context:card.features}).tier])),candidate:Object.fromEntries(selected.map(c=>[c.id,predictTier(b.model,{...c,context:card.features}).tier]))};
    atomicJson(path.join(dir,id+'-'+c.sha256.slice(0,16)+'.predictions.json'),{made_at:new Date().toISOString(),baseline:a.id,candidate:b.id,manifest_sha256:digest(manifest),selection:POLICY.validation_selection,predictions});
    planned.push({c,file,base,only,predictions});
  }
  // Phase 2 (parallel, bounded by the PoB host budget): ablation truth; results are used in manifest order.
  const reports=await jobs.mapLimit(planned,limits.builds,p=>{notify('Validation: '+p.c.file);return run({type:'ablation',args:{file:p.file,scenario:'sustained',only:p.only,concurrency:limits.concurrency,base:p.base}});});
  const cases=[],excluded=[];
  planned.forEach((p,i)=>{
    const report=reports[i];
    if(report.rows.some(r=>r.error||r.tier==='error'))throw new Error('Validation contains engine errors; active model retained');
    atomicJson(path.join(dir,id+'-'+p.c.sha256.slice(0,16)+'.json'),report);
    if(report.contract?.input_sha256!==p.c.sha256)throw new Error('Validation XML checksum changed');
    const critical=criticalBuildWarnings(report.baseline?.engine_warnings);
    if(critical.length){excluded.push({file:p.c.file,reasons:critical});return;}
    cases.push({file:p.c.file,rows:report.rows,predictions:p.predictions});
  });
  const validation={excluded,manifest_sha256:digest(manifest),baseline:scoreModel(a.model,cases,{side:'baseline'}),candidate:scoreModel(b.model,cases,{side:'candidate'}),paired:pairedByKind(cases)};
  const head={schema:2,baseline,candidate:id,model_sha256:b.model_sha256,code_sha256:b.provenance.code_sha256,runtime_sha256,policy:POLICY,parallel:limits};
  if(!force&&(validation.candidate.builds<POLICY.validation_builds||validation.candidate.components<POLICY.min_components)){
    const generator={pairs:[],policy:POLICY},result=decideUpdate(validation,generator);
    const report={...head,validation,generator,...result,at:new Date().toISOString()};
    atomicJson(path.join(dir,id+'.json'),report);return report;
  }
  // Generator pairs: every (ascendancy, model) run in its own process with its own POE_LEARNING_MODEL, in parallel.
  const runs=POLICY.generator_ascendancies.flatMap(ascendancy=>[a,b].map(v=>({ascendancy,v,...generatorRun(ascendancy,POLICY)})));
  const generated=await jobs.mapLimit(runs,limits.hosts,r=>{
    notify('Generator: '+r.ascendancy+' / '+r.v.id);
    const out=path.join(dir,id+'-'+r.ascendancy+'-'+r.v.id);
    fs.mkdirSync(out,{recursive:true});atomicJson(path.join(out,'learning-input.json'),{model:r.v.id,policy:POLICY,request:r.request});
    return run({type:'generate',skill:r.skill,args:{...r.args,out}},{env:{POE_LEARNING_MODEL:versionFile(r.v.id,root)}});
  });
  const pairs=POLICY.generator_ascendancies.map((ascendancy,i)=>compareGeneratorReports(ascendancy,generated[2*i],generated[2*i+1]));
  const generator={pairs,policy:POLICY,quality:runQualitySuite()},decision=decideUpdate(validation,generator);
  if(runtimeFingerprint()!==runtime_sha256)throw new Error('Code or data changed during evaluation; active version retained');
  const report={...head,validation,generator,...decision,at:new Date().toISOString()};
  atomicJson(path.join(dir,id+'.json'),report);return report;
}
// UI trigger: evaluate a candidate only after enough new eligible families (training signatures) since the last
// evaluated candidate (or the active model when nothing was evaluated). Manual 'learning evaluate' is unaffected.
export function evaluationTrigger(id,{root=projectRoot,minNewFamilies=null}={}){
  const env=Number(process.env[EVALUATION_TRIGGER.env]);
  const min=minNewFamilies??(Number.isInteger(env)&&env>=0?env:EVALUATION_TRIGGER.min_new_families);
  const s=learningStatus(root),candidate=readVersion(id,root);
  const last=s.evaluations.find(e=>e.candidate!==id&&fs.existsSync(versionFile(e.candidate,root)));
  const referenceId=last?.candidate??s.active?.id??null,reference=referenceId?readVersion(referenceId,root):null;
  const known=new Set(reference?.training_signatures??[]),fresh=candidate.training_signatures.filter(x=>!known.has(x));
  const evaluate=candidate.model_sha256!==reference?.model_sha256&&fresh.length>=min;
  const basis=last?'последней оценки ('+referenceId+')':'активной модели';
  return {evaluate,new_families:fresh.length,min_new_families:min,reference:referenceId,
    reason:evaluate?'Новых семейств с '+basis+': '+fresh.length+' (порог '+min+'): кандидат проверяется':candidate.model_sha256===reference?.model_sha256?'Модель совпадает с '+basis+': проверка не нужна':'Новых семейств с '+basis+': '+fresh.length+' из '+min+'. Проверка кандидата отложена до накопления данных; активная модель сохранена'};
}
// Generator pair. Constraint checks (mana sustain >= 0, elemental resists >= 75) are symmetric: a check both best
// prototypes fail is recorded (shared_failures) and is no regression, but the pair cannot be 'improved' then; a check
// only the candidate fails is a regression. A metric unknown for the candidate only is a regression; unknown for both
// leaves the pair unknown.
export function compareGeneratorReports(ascendancy,a,b,policy=POLICY){
  const pa=a.prototypes.filter(p=>p.status==='passed'),pb=b.prototypes.filter(p=>p.status==='passed');
  const metricKeys=['boss_dps','weakest_max_hit','ehp'];
  const constraintFailures=p=>[...(!Number.isFinite(p.metrics?.mana_sustain)||p.metrics.mana_sustain<0?['mana_sustain']:[]),...['fire','cold','lightning'].filter(k=>!Number.isFinite(p.metrics?.resists?.[k])||p.metrics.resists[k]<75).map(k=>k+'_resist')];
  const validMetrics=p=>metricKeys.every(k=>Number.isFinite(p.metrics?.[k]))&&!constraintFailures(p).length;
  const calculations={baseline:a.calculations,candidate:b.calculations};
  if(!pa.length&&pb.length&&!pb.every(validMetrics))return {ascendancy,status:'unknown',reasons:['Не подтверждены ресурсы или метрики нового прототипа'],baseline:{valid:0,metrics:null},candidate:{valid:0,metrics:null}};
  const best=ps=>[...ps].sort((x,y)=>(y.metrics.boss_dps??-1)-(x.metrics.boss_dps??-1))[0];
  const x=best(pa),y=best(pb);let status='same';const reasons=[];
  if(!x)status=pb.length?'improved':'unknown';
  else if(!y||pb.length<pa.length){status='regressed';reasons.push('Fewer valid generated builds');}
  else {
    const unknownBoth=metricKeys.filter(k=>!Number.isFinite(x.metrics[k])&&!Number.isFinite(y.metrics[k]));
    if(unknownBoth.length)return {ascendancy,status:'unknown',reasons:['Метрика неизвестна в обеих версиях: '+unknownBoth.join(', ')],baseline:{valid:pa.length,metrics:x.metrics},candidate:{valid:pb.length,metrics:y.metrics},calculations};
    for(const key of metricKeys)if(!Number.isFinite(y.metrics[key])||Number.isFinite(x.metrics[key])&&y.metrics[key]<x.metrics[key]*policy.keep_ratio)reasons.push(`${key} regressed or unknown`);
    const fx=constraintFailures(x),fy=constraintFailures(y),newly=fy.filter(k=>!fx.includes(k)),shared=fy.filter(k=>fx.includes(k));
    if(newly.length)reasons.push('Resource or resistance constraint not met: '+newly.join(', '));
    if(reasons.length)status='regressed';
    else if(!shared.length&&y.metrics.boss_dps>=x.metrics.boss_dps*policy.improvement_ratio)status='improved';
    if(shared.length)return {ascendancy,status,reasons,shared_failures:shared,baseline:{valid:pa.length,metrics:x.metrics},candidate:{valid:pb.length,metrics:y.metrics},calculations};
  }
  return {ascendancy,status,reasons,baseline:{valid:pa.length,metrics:x?.metrics??null},candidate:{valid:pb.length,metrics:y?.metrics??null},calculations};
}
export async function learningCommand(args){
  if(args[0]==='effect')return (await import('./learning-effect.mjs')).learningEffectCommand(args.slice(1));
  const {positional,options}=flags(args,['expected','to','min-new-families'],['verify']);const [op,id]=positional;
  if(op==='status')return learningStatus();
  if(op==='baseline')return {id:ensureBaseline()};
  if(op==='candidate'||op==='contextual-candidate'){const v=snapshotModel(projectRoot,{contextual:op==='contextual-candidate'});return {id:v.id,kind:v.model.kind,builds:v.model.builds,components:v.model.rows,keys:Object.keys(v.model.keys).length};}
  if(op==='evaluate')return evaluateCandidate(id,{force:!!options.verify});
  if(op==='trigger')return evaluationTrigger(id,{minNewFamilies:options['min-new-families']!=null?Number(options['min-new-families']):null});
  if(op==='accept')return activate(id,{expected:options.expected});
  if(op==='history')return {active:learningStatus().active?.id??null,entries:activationHistory()};
  if(op==='rollback'){if(options.to)return rollbackTo(options.to,{expected:options.expected});const s=learningStatus();return activate(s.active.previous,{expected:options.expected,rollback:true});}
  throw new Error('Use learning status|history|baseline|candidate|contextual-candidate|evaluate <id>|trigger <id> [--min-new-families N]|accept <id> --expected id|rollback [--to id] --expected id|effect plan|run|summary');
}
export const learningHelp={'learning status|history|baseline|candidate|contextual-candidate|evaluate <id>|trigger <id> [--min-new-families N]|accept <id> --expected id|rollback [--to id] --expected id':'Frozen models (contextual-candidate is experimental removal evidence), validation and neutral generator comparison (policy schema 4: stratified validation, paired per-kind test, symmetric constraints, delivery generator protocol; runs in parallel within the PoB host budget); trigger says whether enough new families arrived since the last evaluation (UI rule); activation gates, history and rollback (--to needs a recorded acceptance). Evaluation is a bounded PoB job.',
  'learning effect plan|run --out <new dir>|summary <dir> [--only ids] [--heldout N] [--calcs G,R,RB] [--baseline order-off|model-none]':'7a: generator with the active model vs without its probe ordering (or without any model) on the scoreboard delivery path, equal PoB budget per side, scoreboard tasks plus held-out families, tiers and inconclusive. run is long (2 workflows per task): frozen code and user consent only'};
