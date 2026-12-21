import {inspectFeasibility,feasibilityFailures,REQUIRED_DELIVERY_CHECKS} from './build-feasibility.mjs';
// S2 foundation. Exact XML is authoritative: unrepresented PoB sections are never discarded.
import {createHash} from 'node:crypto';
import {inspectBuild,runPob,scenarios,decodeBuild} from './pob.mjs';
import {validatePrototype,specFromInspect} from './mechanic-validate.mjs';
import {metrics as coreMetrics,resourceModel,resourceAssessment} from './analysis-core.mjs';
import {loadTree,treeSpecFields} from './tree-graph.mjs';
import {readBuild} from './analysis-candidates.mjs';
// Unparsed lines that count against a kit; flask automation enchants are modelled by the slot's active flag.
// Statless lines (vendor price, crafted-mod cap, socket colours, radius label, cosmetics, fishing, gem XP) change no PoB number.
const STATLESS=/^Item sells for |^Can have up to \d+ Crafted Modifiers|^Has (no )?\d* ?(Red|Green|Blue|White) Sockets?$|^Passage$|Footprints$|\bFish(ing)?\b|Thaumaturgical Lure|Experience Gain of Gems/;
export const kitUnparsed=list=>(list??[]).filter(u=>!(/^Flask \d/.test(u.slot??'')&&/^Used when /.test(u.line??''))&&!STATLESS.test(u.line??''));
// authorItems: true (every line belongs to the author's items) or the seed's own unparsed list (delta: only lines
// absent from it are ours, so a break caused by our item replacement is still caught). Author lines are not
// modelled by PoB: they are reported separately, never counted as parsed.
export function splitUnparsed(list,authorItems=false){
 const lines=kitUnparsed(list);
 if(!authorItems)return {ours:lines,author:[]};
 if(authorItems===true)return {ours:[],author:lines};
 const key=u=>u.slot+'|'+u.line,base=new Set(kitUnparsed(authorItems).map(key));
 return {ours:lines.filter(u=>!base.has(key(u))),author:lines.filter(u=>base.has(key(u)))};
}
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const STATE_CHECKS=REQUIRED_DELIVERY_CHECKS;
export function buildState({xml,scenario,versions}){
 if(typeof xml!=='string'||!xml.trim())throw Error('State requires XML');
 if(!scenario||!versions)throw Error('State requires explicit scenario and versions');
 const inspection=inspectBuild(xml);
 return {schema:'poe-build-state/1',revision:0,xml,inspection,scenario:structuredClone(scenario),versions:structuredClone(versions),key:hash({xml,scenario,versions}),checks:Object.fromEntries(STATE_CHECKS.map(k=>[k,{status:'unknown'}])),limitations:['Nested Clusters reproduction omitted until verified','Aura metadata consistency is not established by this snapshot']};
}
// Conservative dependencies: any XML edit invalidates every check. Narrowing requires evidence.
export function mutateState(state,{xml=state.xml,scenario=state.scenario,versions=state.versions},validate){
 if(typeof validate!=='function')throw Error('State mutation requires validation');
 const next=buildState({xml,scenario,versions});
 const result=validate(structuredClone(next));
 if(result?.valid!==true)throw Error('State mutation rejected');
 next.revision=state.revision+1;next.validation=result;return next;
}

// Shared by search and optimize. Policy checks remain with the caller; ordinary engine/mechanic
// failures cannot be bypassed by an improving score. Unknown checks remain explicitly unknown.
// Evidence-based statuses for checks the calculation itself can establish. They describe the state and
// never add validation failures: policy (hard filters, finalizer) decides what a fail means. A check
// without evidence stays unknown.
export function evidenceChecks({xml,run,scenario,context,authorItems=false}){
 const c={};
 c.engine=run.engine&&run.calculation_contract_sha256&&run.calculation_id?{status:'pass',engine:run.engine,contract:run.calculation_contract_sha256}:{status:'unknown'};
 c.scenarios=!context.definition?{status:'unknown',reason:'scenario_not_defined'}:{status:run.scenario===scenario?'pass':'fail',name:scenario};
 const want=context.definition?.config??null;
 if(want&&run.config){const mismatch=Object.entries(want).filter(([k,v])=>run.config[k]!==v&&!(v===false&&run.config[k]==null)).map(([k])=>k);c.configuration={status:mismatch.length?'fail':'pass',checked:Object.keys(want).length,mismatch};}
 if(Array.isArray(run.unparsed_item_modifiers)){const {ours,author}=splitUnparsed(run.unparsed_item_modifiers,authorItems);c.items={status:ours.length?'fail':'pass',unparsed:ours.length,...(author.length?{author_unparsed:author.length,effect_direction:'unknown',basis:'author item lines not modelled by PoB; numbers are conditional, effect direction unknown'}:{})};}
 const assessment=resourceAssessment(resourceModel(run.output??{}));
 c.resources={status:"unknown",assessment};
 const o=run.output??{},sustain=coreMetrics.mana_sustain.read(o),payable=o.ManaCostPayablePool??o.ManaUnreserved;
 if(Number.isFinite(payable)&&Number.isFinite(o.ManaCost)&&Number.isFinite(sustain))c.resources={assessment,status:!(o.ManaUnreserved<0)&&payable>=o.ManaCost&&sustain>=0?'pass':'fail',mana_unreserved:o.ManaUnreserved,mana_payable_pool:payable,mana_cost:o.ManaCost,mana_sustain:Math.round(sustain*10)/10,basis:'sustained mana without flask-only recovery claims'};
 const costs=resourceModel(o),uncovered=['life','es'].filter(k=>costs[k].cost_per_s>0&&(costs[k].net<0||costs[k].payment.affordable===false));
 if(uncovered.length)c.resources={...c.resources,status:'fail',uncovered_cost_resources:uncovered};
 // Pinned CalcDefence Net*Regen subtracts self/build degeneration (RF, Blood Rage...)
 // and excludes leech. Gross regeneration cannot pay that degeneration twice.
 const netKeys={mana:'NetManaRegen',life:'NetLifeRegen',es:'NetEnergyShieldRegen'};
 // Applied only when PoB reports build degeneration (otherwise Net*Regen equals gross regeneration).
 // A missing skill cost counts as zero: the degeneration itself must still be paid. The fail uses the
 // same use-rate-scaled cost as the checks above; the assessment keeps the continuous-cost balance.
 if(o.TotalBuildDegen>0)for(const [k,key]of Object.entries(netKeys))if(Number.isFinite(o[key])){
  const r=costs[k],gain=o[key]+r.recovery.leech+r.recovery.on_hit,balance=gain-(r.cost_per_s??0);
  assessment.continuous[k]={...assessment.continuous[k],net:gain-(r.cost_per_s_continuous??0),basis:'pob_net_regeneration_after_build_degen_plus_single_target_leech_minus_cost'};
  if(balance<0)c.resources={...c.resources,status:'fail',self_degen_resource:k};
 }
 try{const b=readBuild(null,xml),t=loadTree(),bad=[];
  // Cluster jewels socketed on cluster-generated nodes (ids >= 65536) are nested; their reproduction is not established.
  const nested=[...b.jewels].filter(([node,text])=>node>=65536&&/Cluster Jewel/i.test(text??'')).map(([node])=>node);
  if(nested.length)c.items={status:'unknown',reason:'nested_cluster_reproduction_omitted',nodes:nested};
  for(const id of b.allocated){const n=t.nodes.get(Number(id));if(n?.type!=='mastery')continue;const chosen=b.masteries.filter(m=>m.node===n.id);if(chosen.length!==1||!(n.mastery_effects??[]).some(e=>e.effect===chosen[0].effect))bad.push(n.id);}
  const effects=b.masteries.map(m=>m.effect);if(new Set(effects).size!==effects.length)bad.push('duplicate_effect');
  c.masteries={status:bad.length?'fail':'pass',allocated:b.masteries.length,invalid:bad};
 }catch(e){c.masteries={status:'unknown',reason:String(e.message).slice(0,200)};}
 return c;
}
export function calculatedState({xml,run,scenario,parent=null,accepted=true,authorItems=false}) {
 const versions={engine:run.engine??null,contract:run.calculation_contract_sha256??null};
 const context={name:scenario,definition:scenarios[scenario]??null,config:run.config??null};
 let next=buildState({xml,scenario:context,versions});
 const failures=[];
 if(!run.engine||!run.calculation_contract_sha256||!run.calculation_id)failures.push('engine_provenance_unknown');
 if(run.scenario!==scenario)failures.push('scenario_mismatch');
 if(run.skill_disabled_reason)failures.push('skill_disabled');
 for(const [check,used,available] of [['tree','passive_used','passive_available'],['ascendancy','ascendancy_used','ascendancy_available']]){
  const a=run.budget?.[used],b=run.budget?.[available];
  if(Number.isFinite(a)&&Number.isFinite(b)){
   next.checks[check]={status:a<=b?'pass':'fail',used:a,available:b};
   if(a>b)failures.push(check+'_budget');
  }
 }
 if(run.budget?.disconnected_nodes?.length){next.checks.tree={status:'fail',reason:'disconnected_nodes'};failures.push('disconnected_nodes');}
 const warnings=run.engine_warnings;
 if(Array.isArray(warnings)){
  const unmet=warnings.filter(w=>/do not meet|requirement/i.test(w));
  next.checks.requirements={status:unmet.length?'fail':'pass',basis:'pinned PoB requirement warnings',warnings:unmet};
  if(unmet.length)failures.push('requirements');
  const sockets=warnings.filter(w=>/too many gems|not enough sockets/i.test(w));
  if(sockets.length){next.checks.sockets={status:'fail',warnings:sockets};failures.push('sockets');}
  else next.checks.sockets={status:'pass',basis:'pinned PoB socket warnings'};
 }
 Object.assign(next.checks,evidenceChecks({xml,run,scenario,context,authorItems}));
 let feasibility;
 try{
  feasibility=inspectFeasibility(xml);
  next.checks.sockets=feasibility.sockets;
  const itemFailures=feasibility.items.filter(i=>i.status==='fail'),itemUnknown=feasibility.items.filter(i=>i.status==='unknown');
  if(itemFailures.length||next.checks.items?.status==='fail')next.checks.items={...next.checks.items,status:'fail',structural:itemFailures};
  else if(itemUnknown.length||next.checks.items?.status==='unknown')next.checks.items={...next.checks.items,status:'unknown',structural:itemUnknown};
  failures.push(...feasibilityFailures(feasibility).map(f=>f.code));
 }catch(e){next.checks.sockets={status:'unknown',reason:'physical_validation_unavailable',detail:String(e.message).slice(0,180)};next.checks.items={...next.checks.items,status:next.checks.items?.status==='fail'?'fail':'unknown',reason:'structural_validation_unavailable'};}
 let plain=null;try{plain=decodeBuild(xml).xml;}catch{}
 const mechanics=validatePrototype({...specFromInspect(next.inspection,run),...(plain?treeSpecFields(plain)??{}:{})});
 failures.push(...mechanics.checks.filter(x=>x.status==='fail').map(x=>'mechanic_'+x.id));
 const validation={valid:accepted&&failures.length===0,failures,mechanics,feasibility:feasibility??null,engine_warnings:warnings??null,
  unparsed_item_modifiers:run.unparsed_item_modifiers??null,unparsed_custom_mods:run.unparsed_custom_mods??null,applied_supports:run.applied_supports??null};
 if(parent&&validation.valid){
  const checks=next.checks;
  next=mutateState(parent,{xml,scenario:context,versions},()=>validation);
  next.checks=checks;
 }
 next.validation=validation;
 next.calculation_id=run.calculation_id??null;
 if(authorItems)next.author_items=authorItems; // the export replay judges items the same way
 return next;
}

export function replayDifferences(expected,actual){
 const differences=[];
 // The replay may request the full PoB output (a superset); only metrics the expected run claimed are compared.
 // A claimed metric missing or different in the replay is a difference.
 for(const field of ['output','minion_output']){
  const a=expected[field]??{},b=actual[field]??{};
  for(const key of Object.keys(a)){
   if(typeof a[key]!=='number')continue;
   if(!Number.isFinite(a[key])||!Number.isFinite(b[key])||Math.abs(a[key]-b[key])>Math.max(1e-6,Math.abs(a[key])*1e-8))differences.push(field+'.'+key);
  }
 }
 if(!Object.values(expected.output??{}).some(Number.isFinite))differences.push('output_unknown');
 if(expected.scenario!==actual.scenario)differences.push('scenario');
 if(expected.calculation_contract_sha256!==actual.calculation_contract_sha256)differences.push('engine_contract');
 if(JSON.stringify(expected.applied_supports??null)!==JSON.stringify(actual.applied_supports??null))differences.push('applied_supports');
 return differences;
}

// Independently recompute the exact XML bytes selected for delivery. No edits during replay.
export function verifyStateExport({state,expectedRun,scenario,xml=state.xml,runner=runPob}){
 if(xml!==state.xml)throw Error('Export XML differs from selected state');
 const original=buildState({xml:state.xml,scenario:state.scenario,versions:state.versions});
 if(original.key!==state.key)throw Error('State key does not match export XML/context');
 if(state.scenario.name!==scenario)throw Error('Export scenario does not match state');
 const replay=runner({input:state.xml,scenario,full:true});
 const differences=replayDifferences(expectedRun,replay);
 if(replay.input_sha256!==createHash('sha256').update(decodeBuild(state.xml).xml).digest('hex'))differences.push('replay_input_sha256');
 const next=calculatedState({xml:state.xml,run:replay,scenario,accepted:state.validation?.valid===true,authorItems:state.author_items??false});
 next.revision=state.revision;
 next.checks.export={status:differences.length?'fail':'pass',differences,calculation_id:replay.calculation_id??null};
 next.validation.valid=next.validation.valid&&!differences.length;
 return {state:next,run:replay,valid:next.validation.valid,differences};
}
