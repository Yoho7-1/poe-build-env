import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {kitManifest,quoteKit,importLocalQuotes} from './price-ledger.mjs';
import {runPob} from './pob.mjs';
import {readBuild} from './analysis-candidates.mjs';
import {analyzeEncounter} from './analysis-encounter.mjs';
import {summarise} from './design-metrics.mjs';
import * as B from './design-blueprint.mjs';
import {calculatedState,verifyStateExport} from './design-state.mjs';
import {atomicJson,readJson,projectRoot} from './workspace.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
// Exact delivered variants that still need a dated local quote. Rare rows carry
// their acquisition operations so the quote can state what it includes.
export function quoteRequests(rows){
 const seen=new Map();
 for(const r of rows)for(const c of r.ledger?.components??[])if(c.reasons?.includes('variant_quote_missing')){
  const key=c.id+':'+c.variant;if(!seen.has(key))seen.set(key,{id:c.id,variant:c.variant,kind:c.kind,description:c.description,includes:c.includes??[],acquisition:c.acquisition??null,candidates:[]});
  seen.get(key).candidates.push(r.index);
 }
 return {schema:'poe-quote-requests/1',note:'Fill a poe-local-prices/1 quote per row from recorded evidence; the base price is not the item cost',requests:[...seen.values()]};
}
export function rankPackages(rows,priority='cost'){
 const eligible=rows.filter(r=>r.eligible);
 const objectives=[{key:'cost',dir:'min'},...['boss_dps','weakest_max_hit','ehp'].map(key=>({key,dir:'max'}))];
 const vectors=eligible.map(r=>({id:r.index,cost:r.ledger.exact_chaos.high,...r.metrics}));
 const front=B.paretoFront(vectors,objectives).front.map(r=>r.id);
 const pool=eligible.filter(r=>front.includes(r.index));
 pool.sort((a,b)=>{const x=priority==='cost'?a.ledger.exact_chaos.high:a.metrics[priority],y=priority==='cost'?b.ledger.exact_chaos.high:b.metrics[priority];return (priority==='cost'?1:-1)*((x??-Infinity)-(y??-Infinity))||a.ledger.exact_chaos.high-b.ledger.exact_chaos.high||a.index-b.index;});
 return {selected:pool[0]?.index??null,pareto:front};
}
// Explicit bundles are replayed sequentially; dependencies are not independent alternatives.
export function loadPlans(source,input){
 if(!source)return [];
 const data=typeof source==='string'?readJson(source):source;
 if(data.schema!=='poe-local-plans/1'||data.base_sha256!==sha(input)||!Array.isArray(data.plans)||data.plans.length>12)throw Error('Expected bounded poe-local-plans/1 bound to exact base_sha256');
 const ids=new Set();
 for(const p of data.plans){
  if(!/^[a-zA-Z0-9_-]+$/.test(p.id)||ids.has(p.id)||!Array.isArray(p.steps)||!p.steps.length)throw Error('Invalid or duplicate plan');ids.add(p.id);
  const done=new Set(),resources=new Set();
  for(const step of p.steps){
   if(!step.id||done.has(step.id)||!Array.isArray(step.resources)||!step.resources.length||!step.changes||typeof step.changes!=='object')throw Error('Plan steps require id, resources and changes');
   if((step.requires??[]).some(id=>!done.has(id))||step.resources.some(id=>resources.has(id)))throw Error('Unsatisfied dependency or resource conflict');
   if(Object.keys(step.changes).some(k=>!['replace_items','skills','tree','jewels'].includes(k)))throw Error('Unsupported mutation domain');
   done.add(step.id);step.resources.forEach(id=>resources.add(id));
  }
 }
 return data.plans;
}
export function finalizeKits({xml,alternatives=null,plans=null,quotes,out,league,platform,budgetChaos,request=null,completedRows=[]}){
 if(!out||!quotes||(budgetChaos!=null&&(!Number.isFinite(budgetChaos)||budgetChaos<0)))throw Error('finalize requires out, quotes and valid budget');
 if(request){request=B.validateRequest(structuredClone(request));B.assertSupportedCriteria(request);
  if(request.budget?.amount!=null){if(request.budget.currency!=='chaos')throw Error('Request budget requires explicit chaos currency');if(budgetChaos!=null&&budgetChaos!==request.budget.amount)throw Error('Conflicting request and finalize budgets');budgetChaos=request.budget.amount;}
 }
 const data=importLocalQuotes(quotes),list=alternatives?readJson(alternatives):[];
 if(!Array.isArray(list)||list.length>12||list.some(x=>typeof x!=='string'))throw Error('Alternatives must be at most 12 XML paths');
 const input=fs.readFileSync(xml,'utf8'),bundles=loadPlans(plans,input);
 if(list.length+bundles.length>12)throw Error('At most 12 alternatives including plans');
 const dir=path.resolve(out);fs.mkdirSync(dir,{recursive:true});const rows=[...completedRows];
 const report={schema:'poe-local-final/2',status:'unconfirmed',selected:null,certified:false,alternatives:rows,pareto:[],request,selection_policy:request?.preferences?.priority??'cost',omitted:['probabilistic craftsim routes and route costs','independent acquisition verification','nested cluster reproduction'],limitations:['Conditional PoB calculation, not game test','Delivered item quotes must include all acquisition operations']};
 const persist=()=>{Object.assign(report,rankPackages(rows,report.selection_policy));const chosen=rows.find(r=>r.index===report.selected);report.certified=!!chosen&&!chosen.unknown_checks.length;report.status=chosen?'selected_conditional':'unconfirmed';atomicJson(path.join(dir,'report.json'),report);atomicJson(path.join(dir,'quote-requests.json'),quoteRequests(rows));if(chosen)fs.copyFileSync(path.resolve(projectRoot,chosen.xml),path.join(dir,'selected.xml'));else fs.rmSync(path.join(dir,'selected.xml'),{force:true});};
 persist();
 for(const [index,candidate] of [{file:xml},...list.map(file=>({file})),...bundles.map(plan=>({plan}))].entries()){
  if(rows.some(r=>r.index===index))continue;
  const file=path.join(dir,`candidate-${index}.xml`);let current=candidate.file?fs.readFileSync(candidate.file,'utf8'):input;
  try{
   for(const [n,step] of (candidate.plan?.steps??[]).entries()){
    const stage=path.join(dir,`candidate-${index}-step-${n}.xml`);runPob({input:current,scenario:'sustained',changes:step.changes,saveXml:stage});current=fs.readFileSync(stage,'utf8');
   }
   fs.writeFileSync(file,current);
   const run=runPob({input:current,scenario:'sustained'}),result=verifyStateExport({state:calculatedState({xml:current,run,scenario:'sustained'}),expectedRun:run,scenario:'sustained'});
   const build=readBuild(file),boss=request?analyzeEncounter({file,spec:{enemy:'map_boss',tier:request.map_tier,mods:[]}}):null,rare=request?analyzeEncounter({file,spec:{enemy:'rare',tier:request.map_tier,mods:[]}}):null;
   const metrics=summarise(result.run,boss,rare,{types:[],minion_types:[]},build.groups.filter(g=>g.enabled&&!g.source));metrics.clear_score=null;
   const failures=request?B.hardFilters(metrics,request):[];
   if(request&&build.level>request.level)failures.push({code:'level_limit'});
   if(request?.classes.length&&!request.classes.some(c=>c.ascendancy===build.ascendancy))failures.push({code:'ascendancy_mismatch'});
   if(request?.skill&&!build.groups.find(g=>g.index===build.main_socket_group)?.gems.some(g=>g.name===request.skill&&g.enabled))failures.push({code:'skill_mismatch'});
   if(request&&(request.themes.length||request.avoid_themes.length))failures.push({code:'theme_validation_unknown',status:'unknown'});
   const ledger=quoteKit(kitManifest(file),data,{league:league??data.league,platform:platform??data.platform,budgetChaos});
   const stateFile=file+'.state.json';atomicJson(stateFile,result.state);
   const unknown=Object.entries(result.state.checks).filter(([,v])=>v.status==='unknown').map(([k])=>k);
   rows.push({index,plan:candidate.plan?.id??null,xml:path.relative(projectRoot,file),state_key:result.state.key,state_file:path.relative(projectRoot,stateFile),calculation_id:result.run.calculation_id,export_valid:result.valid,unknown_checks:unknown,ledger,metrics,failures,encounters:{boss:boss?.calculation_id??null,rare:rare?.calculation_id??null},diagnostics:result.state.validation,eligible:result.valid&&!failures.length&&ledger.status==='within_budget'});persist();
  }catch(e){persist();throw e;}
 }
 return report;
}
