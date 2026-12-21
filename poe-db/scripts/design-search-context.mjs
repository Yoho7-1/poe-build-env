// Request-directed exploration proxies; encounter delivery gates remain authoritative.
import {createHash} from 'node:crypto';
import {balancedScore} from './design-metrics.mjs';
export const xmlIdentity=xml=>createHash('sha256').update(xml).digest('hex');
const keys={balanced:'balanced',boss_dps:'boss_dps',rare_dps:'rare_dps',weakest_max_hit:'maxhit',ehp:'ehp',mana_sustain:'mana',life:'life'};
export function requestScore(request,state,start){
 const withBalance=x=>({...x,balanced:balancedScore(x.boss_dps??x.dps,x.ehp)??undefined});
 const v=withBalance(state.values),b=withBalance(start.values);
 const priority=request.preferences?.priority??'boss_dps',key=priority==='cost'?'cost':keys[priority];
 const preferenceKey=['boss_dps','rare_dps'].includes(key)&&!Number.isFinite(v[key])?'dps':key;
 const known=Number.isFinite(v[preferenceKey]),base=Number.isFinite(b[preferenceKey])?Math.max(1,Math.abs(b[preferenceKey])):1;
 // Bounded preference reward cannot outweigh a complete known requirement deficit.
 let score=known?Math.atan((priority==='cost'?-1:1)*(v[preferenceKey]-(b[preferenceKey]??0))/base)/Math.PI:-1;
 for(const [name,min] of Object.entries(request.minimum_requirements??{})){
  if(min==null)continue;const value=v[keys[name]??name];
  // Unsupported encounter metrics remain unknown, never inferred as satisfied.
  score-=!Number.isFinite(value)?2:Math.max(0,Math.min(2,(min-value)/Math.max(1,Math.abs(min))));
 }
 if(request.mandatory?.mana_sustained)score-=!Number.isFinite(v.mana)?2:v.mana<0?1+Math.atan(-v.mana)/Math.PI:0;
 if(request.mandatory?.resistances_capped){
  for(const type of ['Fire','Cold','Lightning']){const actual=v[type+'Resist'],cap=v[type+'ResistMax'];score-=!Number.isFinite(actual)||!Number.isFinite(cap)?2:Math.max(0,(cap-actual)/Math.max(1,cap));}
 }
 return score;
}
export function trajectoryBefore({parent,move,input,request}){
 return {schema:'poe-search-trajectory/1',label_task:'transition',status:'pending',parent:parent?.key??null,parent_xml_sha256:xmlIdentity(input),before:parent?.values??null,request:{minimum_requirements:request.minimum_requirements??null,mandatory:request.mandatory??null,preferences:request.preferences??null},action:move.kind==='package'?'package':move.changes?.remove_nodes?.length&&!move.changes?.add_nodes?.length?'removal':move.changes?.add_nodes?.length&&!move.changes?.remove_nodes?.length?'addition':'replacement',move:{id:move.id??'seed',kind:move.kind??'seed',changes:move.changes??{},members:move.members??null,resources:move.resource??null},scenario:'sustained',omitted:['independent acquisition verification','game validation'],training_eligible:false};
}
export function trajectoryAfter(row,{snapshot,run,values}){
 const delta=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Number.isFinite(v)&&Number.isFinite(row.before?.[k])?v-row.before[k]:null]));
 return Object.assign(row,{status:'calculated',xml_sha256:xmlIdentity(snapshot.xml),state:snapshot.key,after:values,delta,engine:run.engine??null,contract:run.calculation_contract_sha256??null,config:run.config??null,resources:run.budget??null,validation:snapshot.validation,checks:snapshot.checks,engine_warnings:run.engine_warnings??null,applied_supports:run.applied_supports??null});
}
