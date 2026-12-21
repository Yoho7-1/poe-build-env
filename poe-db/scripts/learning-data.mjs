import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {modelContext,TIER_LABELS} from './contextual-tier.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
export const learningFamily=card=>JSON.stringify([card.features?.ascendancy??null,card.features?.main_skill??null,card.features?.damage_scope??null,card.features?.primary_form??null]);
export function reportEligibility(report,card,{engineCommit=null}={}) {
  const reasons=[];
  if(!card?.identity?.pob_sha256||report.contract?.input_sha256!==card.identity.pob_sha256)reasons.push('source_identity_unknown_or_mismatch');
  if(!report.contract?.calculation_contract_sha256||!report.contract?.engine_commit)reasons.push('missing_engine_contract');
  if(engineCommit&&report.contract?.engine_commit!==engineCommit)reasons.push('engine_mismatch');
  if(report.patch!=='3.30'||report.game!=='poe1'||report.scenario!=='sustained'||report.contract?.scenario!==report.scenario)reasons.push('scope_mismatch');
  if(JSON.stringify(report.thresholds)!==JSON.stringify({core:25,major:10,minor:2}))reasons.push('threshold_mismatch');
  if(report.truncated||!report.rows?.length||report.rows.some(r=>r.error||!TIER_LABELS.includes(r.tier)))reasons.push('incomplete_or_error');
  if((report.rows??[]).some(r=>!r.error&&!Number.isFinite(r.offense_loss_pct)&&!Number.isFinite(r.defense_loss_pct)))reasons.push('measured_effect_unknown');
  const warnings=report.baseline?.engine_warnings;
  if(!Array.isArray(warnings)||!Object.values(report.baseline?.values??{}).some(Number.isFinite))reasons.push('baseline_unknown');
  if((warnings??[]).some(w=>/do not meet|too many gems|not enough sockets|main skill.*disabled|unreserved Mana is negative/i.test(typeof w==='string'?w:w.detail??w.code??'')))reasons.push('invalid_baseline_warning');
  if(report.baseline?.unmet_requirements?.length)reasons.push('unmet_baseline_requirements');
  return {eligible:reasons.length===0,reasons};
}
// Reads only the exact immutable version manifest; never scans unrelated reports.
export function evidenceDataset(version,{root,engineCommit=version.provenance?.environment?.versions?.pob_commit??null}={}){
  const cards=new Map(version.norm_cards.map(c=>[path.basename(c.identity.file,'.xml'),c])),manifest=[],rows=[];
  for(const ref of version.provenance.reports){const raw=fs.readFileSync(path.resolve(root,ref.file));const report=JSON.parse(raw),card=cards.get(path.basename(ref.file,'.json'));
    const status=reportEligibility(report,card,{engineCommit});if(hash(raw)!==ref.sha256){status.eligible=false;status.reasons.push('frozen_report_changed');}
    const family=card?learningFamily(card):null;
    manifest.push({file:ref.file,sha256:ref.sha256,input_sha256:report.contract?.input_sha256??null,family,...status});
    if(!status.eligible)continue;
    for(const r of report.rows)rows.push({...r,build:report.contract.input_sha256,family,context:modelContext(card),task:'removal',evidence:{report_sha256:ref.sha256,contract:report.contract,measured_utility_only:true},unmodelled_utility:['negligible','removal_improves'].includes(r.tier),effects:{movement:r.movement_speed_mod??null,resists:r.resist_changes??null,requirements:r.unmet_requirements??null}});
  }
  return {rows,manifest};
}
export function groupedManifest(rows,{seed='contextual-removal-v1'}={}){
  const families=[...new Set(rows.map(r=>r.family))].sort(),assignments=Object.fromEntries(families.map(f=>[f,parseInt(hash(seed+f).slice(0,8),16)%5]));
  return {schema:1,seed,task:'removal',split_unit:'ascendancy/main_skill/damage_scope/primary_form',roles:{train:[0,1,2],dev:[3],final:[4]},assignments,final_test_rule:'Do not inspect final labels until model and parameters are frozen; historical use of corpus is unknown.'};
}
