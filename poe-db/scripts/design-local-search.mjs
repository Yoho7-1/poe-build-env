import fs from 'node:fs';
import {randomUUID} from 'node:crypto';
import path from 'node:path';
import {beamSearch,proposeBuildMoves,normaliseChanges} from './design-search.mjs';
import {runPob} from './pob.mjs';
import {calculatedState} from './design-state.mjs';
import {valuesOf} from './design-optimize.mjs';
import {finalizeKits} from './price-finalize.mjs';
import {kitUnparsed} from './design-metrics.mjs';
import {atomicJson} from './workspace.mjs';
import {currentCalculationControl} from './calculation-control.mjs';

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
export function allocateMoves(pool,{pressure='explore',cursor=0,limit=1,tried=new Set()}={}){
 const category=m=>m.kind==='rare'?(m.operation?.op==='raise'?'rare-up':'rare-down'):m.kind;
 const buckets=new Map();for(const m of pool)if(!tried.has(m.id)){const c=category(m);if(!buckets.has(c))buckets.set(c,[]);buckets.get(c).push(m);}
 const present=[...buckets.keys()],ranked=ORDER[pressure]?[...ORDER[pressure].filter(c=>buckets.has(c)),...present.filter(c=>!ORDER[pressure].includes(c)).sort()]:present.sort();
 const lead=ORDER[pressure]?cursor%Math.max(1,Math.min(3,ranked.length)):cursor%Math.max(1,ranked.length);
 const cycle=[...ranked.slice(lead),...ranked.slice(0,lead)],moves=[];
 while(moves.length<limit&&cycle.some(c=>buckets.get(c).length))for(const c of cycle)if(buckets.get(c).length&&moves.length<limit)moves.push(buckets.get(c).shift());
 return {moves,allocation:{pressure,categories:cycle,skipped_tried:pool.filter(m=>tried.has(m.id)).length,picked:moves.map(m=>m.id)}};
}

// The existing beam owns exploration. Only the complete-kit finalizer can
// publish affordability; heuristic item proposals carry no acquisition claim.
export function automaticLocalSearch({request,quotes,dir,budgetCalcs,gems}) {
 const out=path.join(dir,'packages'),searchDir=path.join(dir,'search');fs.mkdirSync(searchDir,{recursive:true});
 const args={xml:request.local_base_xml,quotes,request,budgetChaos:request.budget.amount,out};
 let report=finalizeKits(args); // durable baseline before spending exploration budget
 const coverage={considered:[],rares:[],rejected_before_finalize:[],omitted:['probabilistic craftsim routes and route costs','independent availability verification','NestedClusters replay','alternate main skill architectures'],errors:[]};
 const save=()=>atomicJson(path.join(dir,'automatic-search.json'),coverage);
 report.automatic_search='automatic-search.json';report.omitted.push(...coverage.omitted);save();atomicJson(path.join(out,'report.json'),report);
 const files=[],moves=[],attempt=randomUUID(),triedFrom=new Map();let cursor=0;
 const result=beamSearch({seeds:[{file:request.local_base_xml}],budget:Math.max(1,Math.min(12,Math.floor((budgetCalcs-4)/3))),rounds:3,width:3,keep:0,
  evaluate:(parent,move,n)=>{
   const input=parent?.file??move.file,file=path.join(searchDir,`${attempt}-state-${n}.xml`);
   const changes=parent?normaliseChanges(input,move.changes,gems):{};
   const run=runPob({input:fs.readFileSync(input),changes,scenario:'sustained',saveXml:file});
   const snapshot=calculatedState({xml:fs.readFileSync(file,'utf8'),run,scenario:'sustained'});
   const valid=snapshot.validation.valid&&!Object.values(snapshot.checks).some(c=>c.status==='fail'),values=valuesOf(run.output,run.minion_output);
   // A state PoB cannot fully parse would fail the finalizer's hard filter anyway; skip its
   // encounter/ledger calculations and keep it out of the beam.
   const unparsed=kitUnparsed(run.unparsed_item_modifiers).length; // same rule as the finalizer hard filter
   if(parent&&unparsed){coverage.rejected_before_finalize.push({move:move.id,kind:move.kind,reason:'unparsed_item_mods',count:unparsed});save();return {key:snapshot.key,file,run,values,valid:false,admissible:false,kind:move.kind};}
   if(parent){files.push(file);moves.push({id:move.id,kind:move.kind,members:move.members??null,parent:parent.key,resources:move.resource,preconditions:{parent_state:parent.key},changes});}
   return {key:snapshot.key,file,run,values,valid,admissible:valid,kind:move.kind};
  },
  propose:(state,round,limit)=>{
   currentCalculationControl()?.boundary();
   const rareCoverage=[],pool=proposeBuildMoves({file:state.file,run:state.run,gems,round,limit:Math.max(16,limit*4),allowUnpriced:true,cards:[],rares:true,rareCoverage,mainSkills:!request.skill});
   const row=report.alternatives.find(r=>r.index===(state.file===request.local_base_xml?0:files.indexOf(state.file)+1));
   const tried=triedFrom.get(state.key)??new Set();triedFrom.set(state.key,tried);
   const {moves:proposals,allocation}=allocateMoves(pool,{pressure:pricePressure(row?.ledger),cursor:cursor++,limit,tried});
   proposals.forEach(m=>tried.add(m.id));
   coverage.rares.push({state:state.key,round,slots:rareCoverage});
   coverage.considered.push({state:state.key,round,allocation,pool:pool.length,proposals:proposals.map(m=>({id:m.id,kind:m.kind,resources:m.resource,...(m.acquisition?{operation:m.operation,acquisition_complete:m.acquisition.complete}:{})}))});save();currentCalculationControl()?.boundary();return proposals;
  },
  onStep:({state})=>{
   if(!files.includes(state.file))return;
   // Verify every completed state, including temporary losses; preferences and
   // mandatory criteria are evaluated on final encounters, never beam scores.
   const alternatives=path.join(searchDir,'alternatives.json');atomicJson(alternatives,files.slice(0,12));
   report=finalizeKits({...args,alternatives,completedRows:report.alternatives});
   coverage.moves=moves;save();
  }
 });
 coverage.errors=result.errors;coverage.visited=result.archive.map(s=>({key:s.key,parent:s.parent,move:s.move,values:s.values,valid:s.valid}));save();
 report.automatic_search='automatic-search.json';report.omitted.push(...coverage.omitted);atomicJson(path.join(out,'report.json'),report);return report;
}
