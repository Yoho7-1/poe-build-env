// Paired neutral regression. Baseline and candidate differ only by joint refinement.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
import {generate,loadGems} from './design-generate.mjs';
import {runtimeFingerprint,learningStatus,versionFile} from './learning.mjs';
import {readCards} from './corpus-learn.mjs';
import {projectRoot,atomicJson,hashFile,flags} from './workspace.mjs';
import {createHash} from 'node:crypto';
import {declareComparison,runComparison} from './search-compare.mjs';
export const SEARCH_CASES=[['Juggernaut','Ground Slam'],['Elementalist','Fireball'],['Necromancer','Summon Raging Spirit'],['Deadeye','Barrage'],['Slayer','Cyclone'],['Elementalist','Arc'],['Deadeye','Lightning Arrow'],['Guardian','Summon Skeletons']];
export function benchmarkDesignSearch({out=path.join(projectRoot,'research/lab/benchmarks/system-s0-20261125'),budget=400,cases=SEARCH_CASES,notify=console.log,generateBuild=generate}={}){
 if(!Number.isInteger(budget)||budget<1)throw Error('budget must be a positive integer');
 if(fs.existsSync(path.join(out,'progress.json')))throw Error('Output already contains a benchmark; use a new --out directory');
 const before=runtimeFingerprint(),cards=readCards(),active=learningStatus().active?.id??null,oldModel=process.env.POE_LEARNING_MODEL;
 process.env.POE_LEARNING_MODEL=active?versionFile(active):'none';
 const pairs=[];
 atomicJson(path.join(out,'context-cards.json'),cards);
 if(active)fs.copyFileSync(versionFile(active),path.join(out,'model.json'));
 const report={schema:1,started_at:new Date().toISOString(),fingerprint:before,model:active,budget_per_side:budget,cases:pairs,policy:{level:95,map_tier:16,screen_architectures:1,tree_strategies:3,limit:1,seeding:'none (controlled comparison)',novelty:false,ledger_writes:false,objective:'balanced; no personal preferences or monetary budget',difference:'joint_search false / true on identical current generator code'}};
 report.evidence={kind:'paired_generator_comparison',not_evidence_of:['training_gain','gameplay','market_availability'],coverage:{attack:true,spell:true,minion:true,dot:'omitted',trigger:'omitted',monetary_budgets:'unknown',button_requirements:'unknown'},thresholds:{validity:'baseline passed and candidate not passed is regression',damage_ratio_min:1,ehp_ratio_min:1,weakest_max_hit_ratio_min:1},inputs:{cards_sha256:hashFile(path.join(out,'context-cards.json')),model_sha256:active?hashFile(path.join(out,'model.json')):null}};
 atomicJson(path.join(out,'progress.json'),report);
 try{
  for(const [ascendancy,skill] of cases){
   const gem=[...loadGems().values()].find(g=>g.name===skill&&!g.is_support);if(!gem)throw Error('Missing benchmark gem '+skill);
   const pair={ascendancy,skill};
   pairs.push(pair);
   for(const [label,joint_search] of [['baseline',false],['candidate',true]]){
    if(runtimeFingerprint()!==before)throw Error('Code/data changed during comparison');
    notify(`${ascendancy}: ${label}`);
    const request={schema:'poe-design-request/1',classes:[{ascendancy}],themes:[],avoid_themes:[],level:95,map_tier:16,assumptions:['Neutral paired joint-search regression; no personal profile'],joint_search};
    const sideOut=path.join(out,ascendancy,gem.id,label);
    atomicJson(path.join(sideOut,'request.json'),request);
    const generated=generateBuild({request,onlyGems:[gem.id],limit:1,screen:1,budgetCalcs:budget,concurrency:2,out:sideOut,lab:false,seed:'none',novelty:false,seedCards:()=>cards});
    if(runtimeFingerprint()!==before)throw Error('Code/data changed during comparison');
    const p=generated.prototypes.find(p=>p.metrics);
    pair[label]={status:p?.status??'not_evaluated',metrics:p?.metrics??null,failures:p?.failures??[],calculations:generated.calculations,timing_s:generated.timing_s,joint:p?.joint_search??null,xml:p?.xml??null};
    atomicJson(path.join(out,'progress.json'),report);
   }
   const a=pair.baseline,b=pair.candidate;
   pair.delta=Object.fromEntries(['boss_dps','ehp','weakest_max_hit','mana_sustain'].map(k=>[k,Number.isFinite(a.metrics?.[k])&&Number.isFinite(b.metrics?.[k])?{before:a.metrics[k],after:b.metrics[k],pct:a.metrics[k]!==0?(b.metrics[k]/a.metrics[k]-1)*100:null}:null]));
   pair.status=a.status==='passed'&&b.status!=='passed'?'regression':a.status!=='passed'&&b.status==='passed'?'new_valid_result':a.status!=='passed'?'inconclusive':b.joint?.rolled_back?'rolled_back':b.joint?.gain>0?'improved_in_search_objective':'unchanged';
   if(pair.status==='unchanged'||pair.status==='improved_in_search_objective'){
    if(['boss_dps','ehp','weakest_max_hit'].some(k=>!Number.isFinite(a.metrics?.[k])||!Number.isFinite(b.metrics?.[k])))pair.status='inconclusive';
    else if(['boss_dps','ehp','weakest_max_hit'].some(k=>b.metrics[k]<a.metrics[k]))pair.status='regression';
   }
   atomicJson(path.join(out,'progress.json'),report);
  }
  report.fingerprint_after=runtimeFingerprint();if(report.fingerprint_after!==before)throw Error('Code/data changed during comparison');
  report.finished_at=new Date().toISOString();report.counts=Object.fromEntries(['regression','new_valid_result','inconclusive','rolled_back','improved_in_search_objective','unchanged'].map(s=>[s,pairs.filter(p=>p.status===s).length]));
  report.limits=['Eight neutral cases (four regressions and four additional tasks), not evidence of a global optimum or general statistical superiority','Same calculation cap; actual used requests shown for both sides','Timing is affected by cache/host warm-up and is not a controlled speed comparison','Prices, availability and gameplay were not independently verified'];
  atomicJson(path.join(out,'report.json'),report);return report;
 }catch(error){report.error=error.message;report.failed_at=new Date().toISOString();atomicJson(path.join(out,'progress.json'),report);throw error;}
 finally{if(oldModel==null)delete process.env.POE_LEARNING_MODEL;else process.env.POE_LEARNING_MODEL=oldModel;}
}
// S7 fair comparison over the same neutral cases. The first four cases are the learning generator
// regression set (validation tier); the rest are independent tasks. Each side is a named variant that
// overlays request fields and generator options; everything else (cards, model, code, budget) is frozen.
export const CASE_TIERS=Object.freeze(Object.fromEntries(SEARCH_CASES.map(([a,s],i)=>[`${a}|${s}`,i<4?'validation':'independent'])));
export const DEFAULT_VARIANTS=Object.freeze({baseline:{id:'joint-off',request:{joint_search:false}},candidate:{id:'joint-on',request:{joint_search:true}}});
export function compareDesignSearch({out,budget=400,cases=SEARCH_CASES,variants=DEFAULT_VARIANTS,thresholds={},generateBuild=generate,fingerprint=runtimeFingerprint,cards=readCards(),model=learningStatus().active?.id??null,findGem=skill=>[...loadGems().values()].find(g=>g.name===skill&&!g.is_support),notify=console.log}={}){
 if(!out)throw Error('--out is required');
 const tasks=cases.map(([ascendancy,skill])=>({id:`${ascendancy}|${skill}`,tier:CASE_TIERS[`${ascendancy}|${skill}`]??'independent',signature:`${ascendancy}|${skill}`,request:{schema:'poe-design-request/1',classes:[{ascendancy}],themes:[],avoid_themes:[],level:95,map_tier:16,assumptions:['Neutral fair search comparison; no personal profile'],skill}}));
 const sides=variants;
 const protocol=declareComparison({name:'design-search',budget,tasks,thresholds,fingerprint:fingerprint(),baseline:{id:sides.baseline.id,version:sides.baseline},candidate:{id:sides.candidate.id,version:sides.candidate},inputs:{cards_sha256:createHash('sha256').update(JSON.stringify(cards)).digest('hex'),model}});
 const oldModel=process.env.POE_LEARNING_MODEL;process.env.POE_LEARNING_MODEL=model?versionFile(model):'none';
 try{return runComparison(protocol,{out,notify,fingerprint,runSide:(id,task,{budget})=>{
  const v=Object.values(sides).find(s=>s.id===id),{skill,...base}=task.request,gem=findGem(skill);if(!gem)throw Error('Missing benchmark gem '+skill);
  const request={...base,...(v.request??{})},sideOut=path.join(out,task.id.replace(/[^A-Za-z0-9]+/g,'-'),id);
  atomicJson(path.join(sideOut,'request.json'),request);
  const g=generateBuild({request,onlyGems:[gem.id],limit:1,screen:1,concurrency:2,lab:false,seed:'none',novelty:false,seedCards:()=>cards,...(v.options??{}),budgetCalcs:budget,out:sideOut});
  const p=g.prototypes?.find(p=>p.metrics);
  const m=p?.metrics,res=m?.resists;
  return {status:p?.status??'not_evaluated',metrics:m??null,calculations:g.calculations,constraints:{resources_ok:m?Number.isFinite(m.mana_sustain)&&m.mana_sustain>=0&&['fire','cold','lightning'].every(k=>Number.isFinite(res?.[k])&&res[k]>=75):null,within_budget:null}}; // neutral cases carry no monetary budget: unknown, never a pass
 }});}finally{if(oldModel==null)delete process.env.POE_LEARNING_MODEL;else process.env.POE_LEARNING_MODEL=oldModel;}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const {options}=flags(process.argv.slice(2));
 const r=benchmarkDesignSearch({...(options.out?{out:path.resolve(options.out)}:{}),...(options.budget?{budget:Number(options.budget)}:{})});console.log(JSON.stringify({counts:r.counts,cases:r.cases.map(p=>({skill:p.skill,status:p.status,delta:p.delta,used:[p.baseline.calculations.used,p.candidate.calculations.used]}))},null,2));
}
