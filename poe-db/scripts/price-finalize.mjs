import {IDENTITY_SCHEMA,identityHash} from './delivered-identity.mjs';
import {marketContext} from './market-context.mjs';
import {deliveryGate} from './build-feasibility.mjs';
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
import {attachCraftEstimates} from './craft-estimate.mjs';
import {craftPricingOptions,craftPricingRequested,priceCraftRequests,craftBudget,withCraftPrices} from './rare-craft-price.mjs';
import {componentsFromItem,quoteAny,withPriceContext} from './design-variants.mjs';
const sha=x=>createHash('sha256').update(x).digest('hex');
// Exact delivered variants that still need a dated local quote. Rare rows carry
// their acquisition operations so the quote can state what it includes.
export function quoteRequests(rows){
 const seen=new Map();
 for(const r of rows)for(const c of r.ledger?.components??[])if(c.cost_class==='unknown'||c.reasons?.length){
  const key=c.id+':'+c.variant+':'+(c.quantity??1);if(!seen.has(key))seen.set(key,{id:c.id,variant:c.variant,kind:c.kind,identity_schema:c.identity_schema??null,quantity:c.quantity??1,description:c.description,includes:c.includes??[],reasons:c.reasons??[],acquisition:c.acquisition??null,candidates:[]});
  seen.get(key).candidates.push(r.index);
 }
 return {schema:'poe-quote-requests/2',identity_schema:IDENTITY_SCHEMA,note:'Record a new poe-local-prices/2 delivered-variant quote per row from recorded evidence; the base price is not the item cost',requests:[...seen.values()],feasibility_actions:rows.filter(r=>r.ledger?.feasibility?.status!=='pass').map(r=>({candidate:r.index,checks:r.ledger?.feasibility??null}))};
}
// Market reference for quote-request rows that the local poe.ninja snapshot can price (uniques, gems,
// cluster jewels): dated snapshot price with source. It is a reference for the user, never acquisition
// evidence: the ledger still needs availability.status 'confirmed', so these rows stay unknown until the
// user confirms them. Rares are not priced here (no feed prices a finished rare). Cached per variant.
function marketComponent(r){
 if(r.acquisition)return null;
 if(r.kind==='gem_quality')return {kind:'currency',name:"Gemcutter's Prism"};
 if(r.kind==='gem'){const m=/^(.+) (\d+)\/(\d+)$/.exec(r.description??'');return m?{kind:'gem',name:m[1],support:true,gem_level:Number(m[2]),gem_quality:Number(m[3])}:null;}
 const c=componentsFromItem(r.id.replace(/^(item|jewel):/,''),r.description??'')[0];
 return c&&['unique','cluster'].includes(c.kind)?c:null;
}
export function marketReferences(doc,{withContext=withPriceContext,league=null,platform=null}={}){
 // No cross-command cache: the latest snapshot/context is part of the evidence.
 return withContext(ctx=>({...doc,market:{league:ctx?.league??league,platform:ctx?.platform??platform},market_reference_note:'Category/variant snapshot references are informational. They are not quotes of a delivered Item or its operations.',requests:doc.requests.map(r=>{
  const c=marketComponent(r);
  if(!c||!ctx)return {...r,market_reference:{cost_class:'unknown',reason:r.acquisition?'rare: no feed prices a finished rare':'price database unavailable or component not in feed'}};
  const q=quoteAny(c,ctx);
  return {...r,market_reference:{cost_class:q.cost_class==='unknown'?'unknown':'estimated',snapshot_cost_class:q.cost_class,scope:'market_reference',chaos:q.chaos??null,chaos_range:q.chaos_range??null,source:q.source??null,date:q.date??null,league:q.league??ctx.league,platform:q.platform??ctx.platform,snapshot_id:q.snapshot_id??null,method:q.method??null,warnings:(q.warnings??[]).map(w=>w.code),omitted:['delivered rolls','Links/colors','corruption/implicits/anoint','Cluster explicit notables','acquisition operations'],quantity:r.quantity??1}};
 })}),{...(league?{league}:{}),...(platform?{platform}:{})});
}
export function quoteDraft(doc,{league=null,platform=null}={}){
 const context=marketContext({league,platform,data:doc.market??null});
 // A draft intentionally has no valid price observations. Category references
 // stay alongside requests; confirming availability alone cannot price them.
 return {schema:'poe-local-prices/2',identity_schema:IDENTITY_SCHEMA,...context,draft:true,quotes:[],requests:doc.requests.map(r=>({...r,price_evidence:null,availability:{status:'unknown',source:null},required_evidence:{scope:'delivered_variant',variant:r.variant,quantity:r.quantity??1,includes:r.includes??[],market:context}})),note:'Record a new dated delivered-variant price observation and acquisition evidence. Do not copy category reference values or includes as observations.'};
}
// Opt-in craftsim route estimates for quote-request rows (request.craft_estimates). Estimates are a separate
// estimated class for the user; they never enter the ledger or within_budget. Cached per exact variant because
// finalize persists after every candidate and the search calls it repeatedly.
const estimateCache=new Map();
export function estimatedQuoteRequests(doc,options){
 if(!options)return doc;
 const opts={episodes:options.episodes??40,seed:options.seed??1,max_steps:options.max_steps??50};
 const key=r=>[r.id,r.variant,opts.episodes,opts.seed,opts.max_steps].join('|');
 const fresh={...doc,requests:doc.requests.filter(r=>!estimateCache.has(key(r)))};
 const done=attachCraftEstimates(fresh,{...opts,limit:options.limit??8});
 for(const r of done.requests)if(r.craft_estimate&&r.craft_estimate.status!=='omitted')estimateCache.set(key(r),r.craft_estimate);
 return {...doc,craft_estimate_options:opts,craft_estimate_note:done.craft_estimate_note,requests:doc.requests.map(r=>estimateCache.has(key(r))?{...r,craft_estimate:estimateCache.get(key(r))}:(done.requests.find(x=>x.id===r.id&&x.variant===r.variant)??r))};
}
// S5: price of each trade-off. Steps along the feasible front ordered by exact cost, plus every
// eligible kit against the base kit (row 0). Chaos per unit of change is a ratio of two PoB-conditional
// numbers on synthetic or imported prices, not a market recommendation; non-positive gains have no rate.
const UNITS={boss_dps:10000,ehp:1000,weakest_max_hit:100};
const delta=(a,b)=>{const d={chaos:round2(b.ledger.exact_chaos.high-a.ledger.exact_chaos.high)};for(const [k,u] of Object.entries(UNITS)){const x=b.metrics?.[k],y=a.metrics?.[k];d[k]=Number.isFinite(x)&&Number.isFinite(y)?round2(x-y):null;d['chaos_per_'+u+'_'+k]=d[k]>0&&d.chaos>0?round2(d.chaos/(d[k]/u)):null;d['chaos_saved_per_'+u+'_'+k+'_lost']=d[k]<0&&d.chaos<0?round2(-d.chaos/(-d[k]/u)):null;}return d;};
const round2=x=>Math.round(x*100)/100;
export function tradeoffReport(rows,front=[]){
 const priced=r=>r?.ledger&&Number.isFinite(r.ledger.exact_chaos?.high)&&['within_budget','over_budget','priced'].includes(r.ledger.status);
 const path_=rows.filter(r=>front.includes(r.index)&&priced(r)).sort((a,b)=>a.ledger.exact_chaos.high-b.ledger.exact_chaos.high);
 const base=rows.find(r=>r.index===0);
 return {units:UNITS,note:'Conditional PoB metrics and local quotes; rates exist only for a gain bought with positive cost, or a loss paid back with savings',
  front_steps:path_.slice(1).map((r,i)=>({from:path_[i].index,to:r.index,...delta(path_[i],r)})),
  vs_base:priced(base)?rows.filter(r=>r.index!==0&&r.eligible&&priced(r)).map(r=>({index:r.index,plan:r.plan??null,...delta(base,r)})):[],
  unpriced:rows.filter(r=>!priced(r)).map(r=>r.index)};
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
// Craft-backed rare estimates (SYSTEM-ROADMAP item 2), opt-in by request: craft_price on rare rows and an
// estimated kit verdict. Separate from the ledger, market references and certification; cached per variant.
export function craftPricedRequests(doc,{request,market={}}={}){
 if(!craftPricingRequested(request))return doc;
 const options=craftPricingOptions(request);
 return withCraftPrices(prices=>priceCraftRequests(doc,{options,prices}),{platform:market.platform??undefined,league:market.league??undefined});
}
export function craftBudgetReport(doc,ledger,{request,budgetChaos=null}={}){
 if(!doc?.craft_pricing)return {status:'omitted',reason:'craft_pricing_not_requested'};
 return craftBudget({ledger,requests:doc.requests,budgetChaos:budgetChaos??ledger?.budget_chaos??null,mode:doc.craft_pricing.mode,k:doc.craft_pricing.k});
}
export function finalizeKits({xml,alternatives=null,plans=null,quotes,out,league,platform,budgetChaos,request=null,completedRows=[]}){
 if(!out||!quotes||(budgetChaos!=null&&(!Number.isFinite(budgetChaos)||budgetChaos<0)))throw Error('finalize requires out, quotes and valid budget');
 if(request){request=B.validateRequest(structuredClone(request));B.assertSupportedCriteria(request);craftPricingOptions(request);
  if(request.budget?.amount!=null){if(request.budget.currency!=='chaos')throw Error('Request budget requires explicit chaos currency');if(budgetChaos!=null&&budgetChaos!==request.budget.amount)throw Error('Conflicting request and finalize budgets');budgetChaos=request.budget.amount;}
 }
 const data=importLocalQuotes(quotes),market=marketContext({request,league,platform,data}),list=alternatives?readJson(alternatives):[];
 ({league,platform}=market);
 if(!Array.isArray(list)||list.length>12||list.some(x=>typeof x!=='string'))throw Error('Alternatives must be at most 12 XML paths');
 const input=fs.readFileSync(xml,'utf8'),bundles=loadPlans(plans,input);
 if(list.length+bundles.length>12)throw Error('At most 12 alternatives including plans');
 const dir=path.resolve(out);fs.mkdirSync(dir,{recursive:true});const binding=identityHash({request,market,data,budgetChaos,input,bundles});
 const candidateInputs=[input,...list.map(file=>fs.readFileSync(file,'utf8')),...bundles.map(()=>input)];
 const rows=completedRows.filter(r=>r.binding===binding&&candidateInputs[r.index]!=null&&r.source_sha256===sha(candidateInputs[r.index])&&r.xml&&fs.existsSync(path.resolve(projectRoot,r.xml))&&sha(fs.readFileSync(path.resolve(projectRoot,r.xml),'utf8'))===r.xml_sha256);
 const report={schema:'poe-local-final/2',status:'unconfirmed',selected:null,certified:false,alternatives:rows,pareto:[],request,selection_policy:request?.preferences?.priority??'cost',omitted:['probabilistic craftsim routes and route costs','independent acquisition verification','nested cluster reproduction'],limitations:['Conditional PoB calculation, not game test','Delivered item quotes must include all acquisition operations']};
 const persist=()=>{Object.assign(report,rankPackages(rows,report.selection_policy));report.tradeoffs=tradeoffReport(rows,report.pareto);const chosen=rows.find(r=>r.index===report.selected);report.certified=chosen?.gate?.certified===true;report.status=chosen?'selected_conditional':'unconfirmed';atomicJson(path.join(dir,'report.json'),report);{const qr=craftPricedRequests(marketReferences(estimatedQuoteRequests(quoteRequests(rows),request?.craft_estimates),market),{request,market});if(qr.craft_pricing){const target=chosen??rows.find(r=>r.index===0);report.craft_budget=target?{candidate:target.index,...craftBudgetReport(qr,target.ledger,{request,budgetChaos})}:{status:'unknown',reason:'no_candidate'};atomicJson(path.join(dir,'report.json'),report);}atomicJson(path.join(dir,'quote-requests.json'),qr);atomicJson(path.join(dir,'quote-draft.json'),quoteDraft(qr,market));}if(chosen)fs.copyFileSync(path.resolve(projectRoot,chosen.xml),path.join(dir,'selected.xml'));else fs.rmSync(path.join(dir,'selected.xml'),{force:true});};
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
   const ledger=quoteKit(kitManifest(file,{requiredWeaponSets:request?.acquisition?.required_weapon_sets??[]}),data,{request,league,platform,budgetChaos});
   const gate=deliveryGate({state:result.state,ledger,request:request??{budget:budgetChaos==null?null:{amount:budgetChaos,currency:'chaos'}},failures});
   const stateFile=file+'.state.json';atomicJson(stateFile,result.state);
   const unknown=Object.entries(result.state.checks).filter(([,v])=>v.status==='unknown').map(([k])=>k),failedChecks=Object.entries(result.state.checks).filter(([,v])=>v.status==='fail').map(([k])=>k);
   rows.push({binding,source_sha256:sha(candidateInputs[index]),xml_sha256:sha(current),gate,index,plan:candidate.plan?.id??null,xml:path.relative(projectRoot,file),state_key:result.state.key,state_file:path.relative(projectRoot,stateFile),calculation_id:result.run.calculation_id,export_valid:result.valid,unknown_checks:unknown,failed_checks:failedChecks,ledger,metrics,failures,encounters:{boss:boss?.calculation_id??null,rare:rare?.calculation_id??null},diagnostics:result.state.validation,eligible:gate.eligible&&['within_budget','priced'].includes(ledger.status)});persist();
  }catch(e){persist();throw e;}
 }
 return report;
}
