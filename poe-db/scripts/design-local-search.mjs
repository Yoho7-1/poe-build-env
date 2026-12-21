import {requestScore,trajectoryBefore,trajectoryAfter} from './design-search-context.mjs';
import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {beamSearch,proposeBuildMoves,normaliseChanges,architectureOf,familyQuota,reservationRepairSource} from './design-search.mjs';
import {readBuild} from './analysis-candidates.mjs';
import {loadTree} from './tree-graph.mjs';
import {runPob} from './pob.mjs';
import {calculatedState} from './design-state.mjs';
import {valuesOf} from './design-optimize.mjs';
import {finalizeKits} from './price-finalize.mjs';
import {splitUnparsed} from './design-metrics.mjs';
import {atomicJson} from './workspace.mjs';
import {currentCalculationControl} from './calculation-control.mjs';

import {components,targetConfig} from './design-objectives.mjs';
const explorationValues=run=>({...components(run.output),...valuesOf(run.output,run.minion_output),life:run.output?.Life??null,...Object.fromEntries(['Fire','Cold','Lightning'].flatMap(t=>[t+'Resist',t+'ResistMax']).map(k=>[k,run.output?.[k]??null]))});
// Price-aware allocation of the per-parent quota between move categories. It
// only orders proposals; every chosen move is still calculated by PoB and the
// complete-kit finalizer decides affordability. Over budget favours cheaper
// neighbours, within budget favours stronger ones, unknown prices explore evenly.
// The lead category rotates among the top three so one kind never monopolises
// a small quota, and moves already tried from the same parent are skipped.
const ORDER={
 reduce:['downgrade','rare-down','simplification','package','auras','tree','rare-up','item','supports','main-skill','jewel','cluster','anoint','ascendancy','mastery','flask'],
 improve:['rare-up','item','tree','supports','main-skill','package','jewel','cluster','anoint','ascendancy','mastery','auras','flask','rare-down','simplification','downgrade'],
};
export const pricePressure=ledger=>ledger?.status==='over_budget'?'reduce':ledger?.status==='within_budget'?'improve':'explore';
export function allocateMoves(pool,{pressure='explore',cursor=0,limit=1,tried=new Set(),reservationDeficit=false}={}){
 const category=m=>m.kind==='rare'?(m.operation?.op==='raise'?'rare-up':'rare-down'):m.kind;
 const buckets=new Map();for(const m of pool)if(!tried.has(m.id)){const c=category(m);if(!buckets.has(c))buckets.set(c,[]);buckets.get(c).push(m);}
 const present=[...buckets.keys()],ranked=ORDER[pressure]?[...ORDER[pressure].filter(c=>buckets.has(c)),...present.filter(c=>!ORDER[pressure].includes(c)).sort()]:present.sort();
 const lead=ORDER[pressure]?cursor%Math.max(1,Math.min(3,ranked.length)):cursor%Math.max(1,ranked.length);
 const cycle=[...ranked.slice(lead),...ranked.slice(0,lead)],moves=[];
 const resourcePool=pool.filter(m=>!tried.has(m.id)&&(m.resource_solution||m.proposal_family?.startsWith('reservation-')));
 const resourceReserve=resourcePool.length&&(reservationDeficit?cursor%3!==2:cursor%3===0)?Math.min(limit,Math.max(1,Math.floor(limit/3))):0;
 for(const m of familyQuota(resourcePool,resourceReserve,cursor)){moves.push(m);for(const bucket of buckets.values()){const i=bucket.findIndex(x=>x.id===m.id);if(i>=0)bucket.splice(i,1);}}
 if(!resourceReserve&&resourcePool.length&&limit>0){const ordinary=pool.filter(m=>!tried.has(m.id)&&!resourcePool.some(r=>r.id===m.id));for(const m of familyQuota(ordinary,1,cursor)){moves.push(m);for(const bucket of buckets.values()){const i=bucket.findIndex(x=>x.id===m.id);if(i>=0)bucket.splice(i,1);}}}
 while(moves.length<limit&&cycle.some(c=>buckets.get(c).length))for(const c of cycle)if(buckets.get(c).length&&moves.length<limit)moves.push(buckets.get(c).shift());
 return {moves,allocation:{pressure,categories:cycle,resource_reserve:resourceReserve,reservation_deficit:reservationDeficit,skipped_tried:pool.filter(m=>tried.has(m.id)).length,picked:moves.map(m=>m.id)}};
}

// The existing beam owns exploration. Only the complete-kit finalizer can
// publish affordability; heuristic item proposals carry no acquisition claim.
export function automaticLocalSearch({request,quotes,dir,budgetCalcs,gems}) {
 const out=path.join(dir,'packages'),searchDir=path.join(dir,'search');fs.mkdirSync(searchDir,{recursive:true});
 const args={xml:request.local_base_xml,quotes,request,budgetChaos:request.budget?.amount??null,out};
 let report=finalizeKits(args); // durable baseline before spending exploration budget
 const coverage={trajectories:[],considered:[],rares:[],rejected_before_finalize:[],omitted:['probabilistic craftsim routes and route costs','independent availability verification','NestedClusters replay','alternate main skill architectures'],errors:[]};
 const save=()=>atomicJson(path.join(dir,'automatic-search.json'),coverage);
 report.automatic_search='automatic-search.json';report.omitted.push(...coverage.omitted);save();atomicJson(path.join(out,'report.json'),report);
 const files=[],moves=[],attempt=randomUUID(),triedFrom=new Map();let cursor=0,rootUnparsed=[];
 // Baseline: sustained + replay + two mandatory encounters. Each new state uses one exploration and four finalization requests.
 const plan={baseline:4,per_state:{exploration:1,finalization:2,scenarios:2},states:Math.max(1,Math.floor((budgetCalcs-4)/5))};coverage.budget_plan=plan;
 const result=beamSearch({seeds:[{file:request.local_base_xml}],budget:plan.states,rounds:Math.min(8,Math.max(3,Math.ceil(plan.states/4))),width:3,keep:0,score:(state,start)=>requestScore(request,state,start),
  prepare:(parent,move)=>parent?{...move,changes:normaliseChanges(parent.file,move.changes,gems,{preservePhysicalSockets:true})}:move,
  evaluate:(parent,move,n)=>{
   const input=parent?.file??move.file,file=path.join(searchDir,`${attempt}-state-${n}.xml`);
   const changes=parent?move.changes:request.target_scenario?{config:targetConfig(request)}:{};
   const trajectory=trajectoryBefore({parent,move:{...move,changes},input:fs.readFileSync(input,'utf8'),request});coverage.trajectories.push(trajectory);save();
   let run;try{run=runPob({input:fs.readFileSync(input),changes,scenario:'sustained',saveXml:file});}catch(e){Object.assign(trajectory,{status:e.stopped?'partial':'failed',error:{message:e.message,code:e.code??null}});save();throw e;}
   if(!parent)rootUnparsed=run.unparsed_item_modifiers??[];
   // Children are judged by the delta against the root: lines already in the base (e.g. a corpus seed's author items) are not ours.
   const snapshot=calculatedState({xml:fs.readFileSync(file,'utf8'),run,scenario:'sustained',authorItems:parent?rootUnparsed:false});
   trajectoryAfter(trajectory,{snapshot,run,values:explorationValues(run)});save();
   const valid=snapshot.validation.valid&&!Object.values(snapshot.checks).some(c=>c.status==='fail'),values=explorationValues(run);
   // A state PoB cannot fully parse would fail the finalizer's hard filter anyway; skip its
   // encounter/ledger calculations and keep it out of the beam.
   const unparsed=splitUnparsed(run.unparsed_item_modifiers,parent?rootUnparsed:false).ours.length; // same rule as the finalizer hard filter
   if(parent&&unparsed){coverage.rejected_before_finalize.push({move:move.id,kind:move.kind,reason:'unparsed_item_mods',count:unparsed});save();return {key:snapshot.key,file,run,values,valid:false,admissible:false,kind:move.kind};}
   if(parent){files.push(file);moves.push({id:move.id,kind:move.kind,members:move.members??null,parent:parent.key,resources:move.resource,preconditions:{parent_state:parent.key},changes});}
   const architecture=architectureOf(readBuild(file),run,loadTree());
   if(!parent){const ledger=report.alternatives.find(r=>r.index===0)?.ledger;if(['priced','within_budget','over_budget'].includes(ledger?.status)&&Number.isFinite(ledger.exact_chaos?.high))values.cost=ledger.exact_chaos.high;}
   return {key:snapshot.key,file,run,values,valid,admissible:valid,architecture:architecture.key,architecture_descriptor:architecture.descriptor,repair_source:!parent&&!unparsed&&reservationRepairSource(run),kind:move.kind};
  },
  propose:(state,round,limit)=>{
   currentCalculationControl()?.boundary();
   const rareCoverage=[],proposalCoverage={},pool=proposeBuildMoves({file:state.file,run:state.run,gems,round,limit:Math.max(16,limit*4),allowUnpriced:true,cards:[],rares:true,rareCoverage,mainSkills:!request.skill,coverage:proposalCoverage});
   const row=report.alternatives.find(r=>r.index===(state.file===request.local_base_xml?0:files.indexOf(state.file)+1));
   const tried=triedFrom.get(state.key)??new Set();triedFrom.set(state.key,tried);
   const {moves:proposals,allocation}=allocateMoves(pool,{pressure:pricePressure(row?.ledger),cursor:cursor++,limit,tried,reservationDeficit:proposalCoverage.reservation_deficit});
   proposals.forEach(m=>tried.add(m.id));
   coverage.rares.push({state:state.key,round,slots:rareCoverage});
   coverage.considered.push({state:state.key,round,allocation,coverage:proposalCoverage,pool:pool.length,proposals:proposals.map(m=>({id:m.id,kind:m.kind,resources:m.resource,...(m.acquisition?{operation:m.operation,acquisition_complete:m.acquisition.complete}:{})}))});save();currentCalculationControl()?.boundary();return proposals;
  },
  onStep:({state})=>{
   if(!files.includes(state.file))return;
   // Verify every completed state, including temporary losses; preferences and
   // encounter delivery gates remain authoritative; request proxies steer the beam.
   const alternatives=path.join(searchDir,'alternatives.json');atomicJson(alternatives,files);
   report=finalizeKits({...args,alternatives,completedRows:report.alternatives});
   const row=report.alternatives.find(r=>r.state_key===state.key);if(['priced','within_budget','over_budget'].includes(row?.ledger?.status)){if(Number.isFinite(row.ledger.exact_chaos?.high))state.values.cost=row.ledger.exact_chaos.high;}
   coverage.moves=moves;save();
  }
 });
 coverage.beam=result.coverage;coverage.errors=result.errors;coverage.visited=result.archive.map(s=>({key:s.key,parent:s.parent,move:s.move,values:s.values,valid:s.valid}));save();
 report.automatic_search='automatic-search.json';report.omitted.push(...coverage.omitted);atomicJson(path.join(out,'report.json'),report);return report;
}
