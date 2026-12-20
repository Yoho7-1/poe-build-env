import {readBuild} from './analysis-candidates.mjs';
import {isRareText,rareAcquisition} from './design-acquisition.mjs';
import {requiredEquipment,requiredJewels} from './delivered-identity.mjs';
import {physicalSocketCheck} from './physical-sockets.mjs';
import {appraiseItem} from './item-appraise.mjs';
import {itemLegality} from './item-legality.mjs';
import {loadCatalog} from '../experiments/craft-lab/v2/catalog.mjs';
let cat=null;const appraisals=new Map();
// Item legality refines the acquisition structural verdict with line sources (item-legality.mjs). A line that
// cannot exist in the 3.30 league ("unavailable_in_league") is a failure for every consumer that only knows
// pass/unknown/fail; legality_status keeps the distinct status.
export function rareLegality(text,acq){
 if(!acq)return null;
 cat??=loadCatalog();
 if(!appraisals.has(text)){let a=null;try{a=appraiseItem(text,cat);}catch{}if(appraisals.size>400)appraisals.delete(appraisals.keys().next().value);appraisals.set(text,a);}
 return itemLegality(acq,appraisals.get(text),cat);
}
const itemStatus=l=>l.status==='unavailable_in_league'?'fail':l.status;
export const REQUIRED_DELIVERY_CHECKS=['tree','ascendancy','masteries','items','requirements','sockets','resources','configuration','scenarios','engine','export'];

export function feasibilityOf(build,{requiredWeaponSets=[],colours=null}={}){
 const equipment=requiredEquipment(build,{requiredWeaponSets}),items=[];
 for(const row of equipment.items){
  const acq=isRareText(row.text)?rareAcquisition(row.text,{slot:row.slot}):null;
  const identity=build.item_identities?.get(row.item_id);
  const legality=rareLegality(row.text,acq);
  items.push({slot:row.slot,slots:row.slots,variant:identity?.variant??null,status:identity?.issues?.length?'fail':legality?itemStatus(legality):'pass',reasons:identity?.issues?.length?identity.issues:legality?.reasons??[],...(legality?{legality_status:legality.status,legality}:{}),acquisition:acq});
 }
 for(const [node,text] of requiredJewels(build).jewels){
  if(!text)continue;
  const acq=isRareText(text)?rareAcquisition(text,{slot:'jewel:'+node}):null;
  const identity=build.item_identities?.get(build.jewel_item_ids?.get(node));
  const nested=node>=65536&&/Cluster Jewel/i.test(text);
  const legality=rareLegality(text,acq);
  const status=identity?.issues?.length||legality&&itemStatus(legality)==='fail'?'fail':nested?'unknown':legality?itemStatus(legality):'pass';
  items.push({slot:'jewel:'+node,status,reasons:[...(identity?.issues??[]),...(nested?['nested_cluster_reproduction_omitted']:[]),...(legality?.reasons??[])],...(legality?{legality_status:legality.status,legality}:{}),acquisition:acq});
 }
 const sockets=physicalSocketCheck(build,{colours});
 for(const set of equipment.required_weapon_sets)if(set!==(build.use_second_weapon_set?2:1))items.push({slot:'weapon_set:'+set,status:'unknown',reasons:['alternate_weapon_set_replay_unverified']});
 const status=items.some(i=>i.status==='fail')||sockets.status==='fail'?'fail':items.some(i=>i.status==='unknown')||sockets.status==='unknown'?'unknown':'pass';
 return {schema:'poe-build-feasibility/1',status,items,sockets,omitted:[...equipment.omitted.map(r=>({slot:r.slot,reason:r.reason})),...requiredJewels(build).omitted],required_weapon_sets:equipment.required_weapon_sets};
}
export function inspectFeasibility(xml,options){return feasibilityOf(readBuild(null,xml),options);}
export function feasibilityFailures(report){return [
 ...report.items.filter(i=>i.status==='fail').map(i=>({code:i.legality_status==='unavailable_in_league'?'item_unavailable_in_league':'item_structural_failure',status:'fail',slot:i.slot,detail:i.reasons.join(', ')})),
 ...report.sockets.issues.filter(i=>i.status==='fail').map(i=>({code:i.code,status:'fail',slot:i.slot}))
];}

// Shared public contract for every delivery path. Unpriced exploration may keep
// unknowns as conditional candidates, but cannot call them certified/affordable.
export function deliveryGate({state,ledger=null,request=null,failures=[],partial=false}){
 const checks=state?.checks??{},unknown=REQUIRED_DELIVERY_CHECKS.filter(k=>!['pass','not_applicable','fail'].includes(checks[k]?.status)),failed=Object.entries(checks).filter(([,v])=>v.status==='fail').map(([k])=>k);
 const mechanicalChecks=state?.validation?.mechanics?.checks;
 const mechanicalUnknown=Array.isArray(mechanicalChecks)?mechanicalChecks.filter(c=>!['not_applicable','pass','fail'].includes(c.status)).map(c=>'mechanics:'+c.id):['mechanics:unjudgeable'];
 unknown.push(...mechanicalUnknown);
 // PoB can sustain the main skill while listing other enabled skills it
 // cannot pay for. A pre-cast or triggered skill needs individual evidence.
 const paymentWarnings=(state?.validation?.engine_warnings??[]).filter(w=>/not (?:have )?enough (?:Mana|Life|Energy Shield) to use/i.test(w));
 if(paymentWarnings.length)unknown.push('resources:skill_payment');
 if(Array.isArray(mechanicalChecks))failed.push(...mechanicalChecks.filter(c=>c.status==='fail').map(c=>'mechanics:'+c.id));
 const monetary=Number.isFinite(request?.budget?.amount);
 const admissible=!partial&&state?.validation?.valid===true&&!failed.length&&!failures.length;
 const affordable=admissible&&ledger?.status==='within_budget';
 const acquisitionPriced=!!ledger&&['priced','within_budget'].includes(ledger.status);
 return {schema:'poe-delivery-gate/1',admissible,eligible:admissible&&(!monetary||affordable),certified:admissible&&!unknown.length&&acquisitionPriced&&(!monetary||affordable),within_budget:affordable,unknown_checks:unknown,failed_checks:failed,partial,
  ...(paymentWarnings.length?{payment_warnings:paymentWarnings}:{})};
}
