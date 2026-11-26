// Cheap saved-evidence study. No PoB, activation, imports or network.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {projectRoot,atomicJson} from './workspace.mjs';
import {readVersion} from './learning.mjs';
import {evidenceDataset,groupedManifest} from './learning-data.mjs';
import {trainTierModel,predictTier} from './corpus-learn.mjs';
import {trainContextualTier,TIER_LABELS} from './contextual-tier.mjs';
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const utility={core:4,major:3,minor:2,negligible:0,removal_improves:-1};
export function studyMetrics(rows,predictions){
  const groups=new Map(),byKind={};let correct=0,brier=0,logloss=0,confidence=0;
  rows.forEach((r,i)=>{const p=predictions[i],ok=p.tier===r.tier;correct+=ok;const probs=p.probabilities??Object.fromEntries(TIER_LABELS.map(t=>[t,t===p.tier?1:0]));
    brier+=TIER_LABELS.reduce((s,t)=>s+(probs[t]-Number(r.tier===t))**2,0);logloss-=Math.log(Math.max(1e-12,probs[r.tier]));confidence+=Math.max(...Object.values(probs));
    byKind[r.kind]??={n:0,correct:0};byKind[r.kind].n++;byKind[r.kind].correct+=ok;
    const k=JSON.stringify([r.build,r.kind]);if(!groups.has(k))groups.set(k,[]);groups.get(k).push({r,p,index:i});
  });
  const kinds=Object.fromEntries(Object.entries(byKind).map(([k,v])=>[k,{n:v.n,accuracy:v.correct/v.n}]));
  const families=new Map();rows.forEach((r,i)=>{const s=families.get(r.family)??{n:0,correct:0};s.n++;s.correct+=predictions[i].tier===r.tier;families.set(r.family,s);});
  let topKRegret=0,pairs=0,ordered=0;
  for(const g of groups.values()){
    const k=Math.min(3,g.length),score=x=>x.p.expected_weight??utility[x.p.tier];const ranked=[...g].sort((a,b)=>score(b)-score(a)||a.index-b.index),ideal=[...g].sort((a,b)=>utility[b.r.tier]-utility[a.r.tier]);
    topKRegret+=(ideal.slice(0,k).reduce((s,x)=>s+utility[x.r.tier],0)-ranked.slice(0,k).reduce((s,x)=>s+utility[x.r.tier],0))/k;
    for(let a=0;a<g.length;a++)for(let b=a+1;b<g.length;b++){const truth=utility[g[a].r.tier]-utility[g[b].r.tier];if(!truth)continue;pairs++;ordered+=Math.sign(score(g[a])-score(g[b]))===Math.sign(truth)?1:score(g[a])===score(g[b])?.5:0;}
  }
  const f1=TIER_LABELS.filter(t=>rows.some(r=>r.tier===t)).map(t=>{let tp=0,fp=0,fn=0;rows.forEach((r,i)=>{tp+=r.tier===t&&predictions[i].tier===t;fp+=r.tier!==t&&predictions[i].tier===t;fn+=r.tier===t&&predictions[i].tier!==t;});return 2*tp/(2*tp+fp+fn||1);});
  return {n:rows.length,builds:new Set(rows.map(r=>r.build)).size,families:families.size,accuracy:correct/rows.length,macro_f1:f1.reduce((a,b)=>a+b,0)/f1.length,family_balanced_accuracy:[...families.values()].reduce((s,x)=>s+x.correct/x.n,0)/families.size,by_kind:kinds,brier:brier/rows.length,log_loss:logloss/rows.length,mean_confidence:confidence/rows.length,ordinal_top3_regret:topKRegret/groups.size,ordinal_pair_accuracy:ordered/pairs};
}
export function runStudy({version,out,root=projectRoot}){
  if(fs.existsSync(out))throw new Error('Study output already exists; evidence is immutable');
  const source=readVersion(version,root),data=evidenceDataset(source,{root}),split=groupedManifest(data.rows);
  fs.mkdirSync(out,{recursive:true});atomicJson(path.join(out,'protocol.json'),{schema:1,source:version,source_model_sha256:source.model_sha256,study_code_sha256:digest(['learning-study.mjs','learning-data.mjs','contextual-tier.mjs','corpus-learn.mjs'].map(f=>fs.readFileSync(new URL(f,import.meta.url),'utf8'))),eligibility:data.manifest,split,predeclared_models:['legacy','balanced_contextual_strength12','balanced_no_context_strength12'],tuning:'none',acceptance:'diagnostic only; cannot activate',ranking:'ordinal removal salience proxies, not addition/replacement utility or actual PoB probe efficiency'});
  const train=data.rows.filter(r=>split.assignments[r.family]<3);
  const models={legacy:trainTierModel(train),contextual:trainContextualTier(train),balanced:trainContextualTier(train.map(r=>({...r,context:{}})))};
  atomicJson(path.join(out,'models.json'),models);
  const report={source:version,eligible_reports:data.manifest.filter(x=>x.eligible).length,excluded_reports:data.manifest.filter(x=>!x.eligible).length,rows:data.rows.length,train_rows:train.length,reasons:{},splits:{},activation:'none'};
  for(const m of data.manifest)for(const reason of m.reasons)report.reasons[reason]=(report.reasons[reason]??0)+1;
  for(const [role,fold] of [['dev',3],['final',4]]){
    const rows=data.rows.filter(r=>split.assignments[r.family]===fold),predictions=Object.fromEntries(Object.entries(models).map(([name,model])=>[name,rows.map(r=>predictTier(model,name==='balanced'?{...r,context:{}}:r))]));
    // Persist predictions before metrics reads truth. Membership and all model parameters already frozen.
    atomicJson(path.join(out,`${role}-predictions.json`),{model_sha256:digest(models),row_ids:rows.map(r=>[r.build,r.id]),predictions});
    report.splits[role]=Object.fromEntries(Object.entries(predictions).map(([name,p])=>[name,studyMetrics(rows,p)]));
  }
  report.final_scope='Prospectively reserved for this fixed study; corpus has historical use, not a historically untouched final test. No parameters tuned on dev or final.';
  report.calibration_scope='Legacy emits a hard tier, scored as one-hot. Its log-loss/Brier are not estimates of a learned probabilistic baseline. Contextual confidence is uncalibrated; held-out calibration must be measured before relying on it.';
  atomicJson(path.join(out,'report.json'),report);return report;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [version,out]=process.argv.slice(2);if(!version||!out)throw new Error('Usage: node scripts/learning-study.mjs <frozen-version-id> <new-output-directory>');
  const r=runStudy({version,out:path.resolve(out)});console.log(JSON.stringify(r));
}
