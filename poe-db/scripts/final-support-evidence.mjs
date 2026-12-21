import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {runPob} from './pob.mjs';
import {readBuild} from './analysis-candidates.mjs';
import {selectedDamage} from './analysis-core.mjs';
import {supportUtility} from './support-utility.mjs';

// Diagnostic only: positive damage is not a claim of strong or unconditional utility.
export function finalSupportEvidence({xml,state,budgetCalcs=6,calculate=runPob}) {
 const input=Buffer.isBuffer(xml)?xml:Buffer.from(xml), hash=createHash('sha256').update(input).digest('hex');
 const evidence={policy:'shadow',status:'unknown',xml_sha256:hash,state_key:state?.key??null,budget:{limit:Math.max(0,Math.min(6,Math.floor(budgetCalcs)||0)),used:0},baseline:null,probes:[],strong_supports:'unknown'};
 const build=readBuild(null,input.toString()),group=build.groups.find(g=>g.index===build.main_socket_group);
 const names=new Set(state?.validation?.applied_supports?.map(s=>s.name)??[]);
 const supports=(group?.gems??[]).map((s,i)=>({...s,index:i+1})).filter(s=>s.enabled&&names.has(s.name));
 const snapshot=r=>({calculation_id:r.calculation_id,selection:r.selection,main_skill:r.main_skill,scenario:r.scenario,config:r.config,engine:r.engine,contract:r.calculation_contract_sha256,damage:selectedDamage(r),applied_supports:r.applied_supports,engine_warnings:r.engine_warnings,unparsed_custom_mods:r.unparsed_custom_mods,unparsed_item_modifiers:r.unparsed_item_modifiers,output:r.output,minion_output:r.minion_output});
 const call=changes=>{evidence.budget.used++;return calculate({input,scenario:state?.scenario?.name??'sustained',full:true,noCache:true,...(changes?{changes}:{})});};
 if(!evidence.budget.limit){evidence.reason='omitted_budget';return evidence;}
 try {
  const base=call();evidence.baseline=snapshot(base);
  if(base.error)throw Error(base.error.message??String(base.error));
  for(const applied of base.applied_supports??[]){if(!supports.some(s=>s.name===applied.name)){const i=group?.gems.findIndex(s=>s.enabled&&s.name===applied.name)??-1;if(i>=0)supports.push({...group.gems[i],index:i+1});}}
  evidence.inherited_evidence='invalidated; exact final replay required';
  for(const support of supports){
   const probe={name:support.name,status:'unknown',reason:'omitted_budget'};evidence.probes.push(probe);
   if(evidence.budget.used>=evidence.budget.limit)continue;
   try{const r=call({skills:{groups:[{group:group.index,remove_gems:[support.index]}]}});probe.without=snapshot(r);delete probe.reason;
    const a=selectedDamage(base),b=selectedDamage(r);
    const same=JSON.stringify(base.main_skill)===JSON.stringify(r.main_skill)&&a.scope===b.scope&&a.basis===b.basis;
    probe.status=same&&a.value!=null&&b.value!=null?(a.value>b.value?'damage_positive_utility_unknown':'damage_nonpositive_utility_unknown'):'unknown';
    if(!same)probe.reason='selection_or_damage_basis_changed';
    // Non-positive damage: record PoB-measured utility from the same two calculations (no extra call).
    if(probe.status==='damage_nonpositive_utility_unknown')probe.utility=supportUtility({withOutput:base.output,withoutOutput:r.output,sameSelection:same});
   }catch(e){probe.reason=e.message;}
  }
  evidence.status='recorded';
 }catch(e){evidence.reason=e.message;}
 return evidence;
}
