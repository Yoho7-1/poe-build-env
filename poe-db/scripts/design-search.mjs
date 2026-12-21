import {physicalSocketCheck,parsePhysicalSockets} from './physical-sockets.mjs';
// Bounded, deterministic joint search. Every score is a whole-build PoB calculation;
// heuristics only propose moves. Intermediate states are never published as accepted builds.
import fs from 'node:fs';
import {pointTransfers} from './design-point-transfers.mjs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {runPob,decodeBuild} from './pob.mjs';
import {projectRoot,atomicJson,flags} from './workspace.mjs';
import {readBuild,generateSupportCandidates,generateUniqueCandidates,generateAnointCandidates} from './analysis-candidates.mjs';
import {mergeChanges} from './analysis-upgrades.mjs';
import {loadTree,allocationRoutes,rootsFor,connectedSet} from './tree-graph.mjs';
import {valuesOf,objective,feasible} from './design-optimize.mjs';
import {nodeValue} from './design-blueprint.mjs';
import {ordinaryJewelTexts,flaskText} from './design-kit.mjs';
import {clusterCandidates,clusterText} from './design-cluster.mjs';
import {packAuraGroups,physicalSocketPlans,socketedItemText,socketGroupIssues} from './design-sockets.mjs';
import {damageOf} from './analysis-encounter.mjs';
import {readCards} from './corpus-learn.mjs';
import {neutralConfig} from './design-seed.mjs';
import {calculatedState,verifyStateExport} from './design-state.mjs';
import {isRareText,rareVariants,rarePackages} from './design-acquisition.mjs';

export const canonicalChanges=value=>JSON.stringify(canonicalValue(value));
function canonicalValue(value){if(Array.isArray(value))return value.map(canonicalValue);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonicalValue(value[k])]));return value;}

const measured=run=>({...valuesOf(run.output,run.minion_output),dps:damageOf(run.output??{},null,run.minion_output).best_dps??null});
export const broadAxes=[{axis:'offence',pattern:/damage|attack speed|cast speed|critical strike/i,weight:1},{axis:'pool',pattern:/maximum Life|maximum Energy Shield/i,weight:1},{axis:'defence',pattern:/resistance|block|suppression|armour|evasion/i,weight:0.7},{axis:'resource',pattern:/mana|reservation/i,weight:0.5}];
export function dominates(a,b){const keys=['dps','ehp','maxhit',...(Number.isFinite(a.mana)&&Number.isFinite(b.mana)?['mana']:[])];const costKnown=Number.isFinite(a.cost)&&Number.isFinite(b.cost);return keys.every(k=>a[k]>=b[k])&&(!costKnown||a.cost<=b.cost)&&(keys.some(k=>a[k]>b[k])||costKnown&&a.cost<b.cost);}
export function paretoStates(states){return states.filter((s,i)=>!states.some((x,j)=>i!==j&&dominates(x.values,s.values)));}
export function packages(candidates,limit=6){
 const out=[];
 for(let i=0;i<candidates.length;i++)for(let j=i+1;j<candidates.length;j++){
  const a=candidates[i],b=candidates[j];if(a.resource===b.resource)continue;
  try{out.push({id:a.id+'+'+b.id,kind:'package',resource:a.resource+'+'+b.resource,changes:mergeChanges([a,b]),members:[a.id,b.id]});}catch{}
 }
 const priority=p=>{const kinds=p.members.map(id=>candidates.find(c=>c.id===id)?.kind);return kinds.includes('item')&&(kinds.includes('tree')||kinds.includes('ascendancy'))?0:kinds.includes('jewel')&&kinds.includes('tree')?1:kinds.includes('item')?2:3;};
 return out.sort((a,b)=>priority(a)-priority(b)||a.id.localeCompare(b.id)).slice(0,limit);
}
// Used by real PoB search and small exhaustive-oracle tests. The budget includes starts.
export function beamSearch({seeds,evaluate,propose,budget=64,width=4,rounds=4,mode='beam',metric='balanced',score=null,keep=0.97,onStep=()=>{},prepare=(parent,move)=>move,diversity=s=>s.architecture??s.kind}){
 let used=0;const archive=[],seen=new Set(),attempted=new Set(),errors=[];
 const coverage={generated:0,evaluated:0,duplicate:0,invalid:0,errors:0,pruned_by_quota:0};
 const assess=(parent,move)=>{
  if(used>=budget)return null;
  let prepared;try{prepared=prepare(parent,move);}catch(e){if(e.stopped)throw e;const key=(parent?.key??'seed')+':prepare:'+canonicalChanges(move.changes??move);if(!attempted.has(key)){attempted.add(key);errors.push({move:move.id,error:e.message});coverage.errors++;}else coverage.duplicate++;return null;}
  const transition=(parent?.key??'seed')+':'+canonicalChanges(prepared.changes??prepared);
  if(attempted.has(transition)){coverage.duplicate++;return null;}attempted.add(transition);used++;coverage.evaluated++;
  try{const state=evaluate(parent,prepared,used);if(!state||state.error){errors.push({move:move?.id,error:state?.error??'no result'});coverage.errors++;return null;}
   if(seen.has(state.key)){coverage.duplicate++;return null;}seen.add(state.key);
   if(state.admissible===false)coverage.invalid++;
   state.architecture??=prepared.architecture;state.parent=parent?.key??null;state.move=move?.id??'seed';state.kind=move?.kind??'seed';archive.push(state);onStep({used,state});return state;
  }catch(e){if(e.stopped)throw e;errors.push({move:move?.id,error:e.message});coverage.errors++;return null;}
 };
 for(const seed of seeds){if(used>=budget)break;assess(null,seed);}
 const start=archive[0];if(!start)throw Error('No valid initial state: '+errors.map(e=>e.error).join('; '));
 const finalOK=s=>s.valid!==false&&!feasible(s.values,start.values,{keep}).length;
 const rank=s=>score?score(s,start):objective(s.values,start.values,metric);
 let frontier=archive.filter(s=>s.admissible!==false||s.repair_source===true).slice(0,mode==='greedy'?1:width);
 for(let round=0;round<rounds&&used<budget&&frontier.length;round++){
  const children=[];
  for(const parent of frontier){
   const quota=Math.max(1,Math.floor((budget-used)/Math.max(1,frontier.length*(rounds-round))));
   const moves=propose(parent,round,quota);coverage.generated+=moves.length;coverage.pruned_by_quota+=Math.max(0,moves.length-quota);
   for(const move of moves.slice(0,quota)){
    const child=assess(parent,move);if(!child||child.admissible===false)continue;
    // Beam may keep a valid temporary loss; greedy accepts improving feasible edits only.
    if(mode==='greedy'&&(!finalOK(child)||rank(child)<=rank(parent)))continue;
    children.push(child);
   }
  }
  const ranked=[...frontier,...children].sort((a,b)=>rank(b)-rank(a)||a.key.localeCompare(b.key));
  if(mode==='greedy'){frontier=ranked.slice(0,1);continue;}
  const next=[],kinds=new Set();
  for(const s of [...paretoStates(ranked),...ranked])if(!kinds.has(diversity(s))&&next.length<Math.max(1,width-1)){next.push(s);kinds.add(diversity(s));}
  const exploratory=children.filter(s=>!next.includes(s)&&rank(s)<rank(start)).sort((a,b)=>rank(b)-rank(a))[0]??children.find(s=>!next.includes(s)&&!kinds.has(diversity(s)));
  if(exploratory&&next.length<width)next.push(exploratory);
  for(const s of ranked)if(!next.includes(s)&&next.length<width)next.push(s);
  frontier=next;
 }
 const accepted=archive.filter(finalOK).sort((a,b)=>rank(b)-rank(a)||a.key.localeCompare(b.key));
 return {start,best:accepted[0]??start,pareto:paretoStates(accepted),archive,errors,coverage,used,budget,mode};
}

function diversifyMoves(list,limit){const buckets=new Map(),seen=new Set();for(const c of list){if(seen.has(c.id))continue;seen.add(c.id);if(!buckets.has(c.kind))buckets.set(c.kind,[]);buckets.get(c.kind).push(c);}const out=[];while(out.length<limit&&[...buckets.values()].some(b=>b.length))for(const bucket of buckets.values())if(bucket.length&&out.length<limit)out.push(bucket.shift());return out;}
export const moveFamily=m=>m.proposal_family??(m.kind==='package'?'package':m.kind);
// Family quotas apply before global truncation; rotating tail is an explicit exploration reserve.
export function familyQuota(moves,limit,round=0){
 const buckets=new Map(),seen=new Set();for(const m of moves){const key=canonicalChanges(m.changes??m);if(seen.has(key))continue;seen.add(key);const family=moveFamily(m);if(!buckets.has(family))buckets.set(family,[]);buckets.get(family).push(m);}
 const entries=[...buckets.entries()].sort(([a],[b])=>a.localeCompare(b));if(!entries.length)return [];
 const lead=round%entries.length,cycle=[...entries.slice(lead),...entries.slice(0,lead)],out=[];
 for(const [,bucket] of cycle)if(bucket.length>3&&round%2){const i=2+round%(bucket.length-2);[bucket[0],bucket[i]]=[bucket[i],bucket[0]];}
 while(out.length<limit&&cycle.some(([,b])=>b.length))for(const [,b] of cycle)if(b.length&&out.length<limit)out.push(b.shift());return out;
}
// E0 (26.11.2026): route + jewel/cluster + item triples are off until E4 tests them against ordinary refinement with
// equal resources (no measurement, one observed DPS loss: progress/e0-optin-inventory.md #5). 12 = the former quota.
export const JOINT_CONSTRUCTION_LIMIT = 0;
export function dependentPackages(moves,{round=0,coverage={},jointLimit=JOINT_CONSTRUCTION_LIMIT}={}){
 const families=new Map();for(const m of moves){const key=moveFamily(m);if(!families.has(key))families.set(key,[]);families.get(key).push(m);}
 const representatives=[...new Set([...families.values()].flatMap(b=>[...b.slice(0,2),...b.filter(m=>m.resource_solution).slice(0,2),...(b.length>2?[b[2+round%(b.length-2)]]:[])]))],out=[],seen=new Set();
 coverage.merged=0;coverage.conflict=[];
 const add=parts=>{if(new Set(parts.map(m=>m.resource)).size!==parts.length)return;const id=parts.map(m=>m.id).sort().join('+');if(seen.has(id))return;seen.add(id);
  try{const changes=mergeChanges(parts);out.push({id,kind:'package',resource:parts.map(m=>m.resource).join('+'),proposal_family:'package:'+parts.map(moveFamily).sort().join('+'),architecture:parts.map(m=>m.architecture??moveFamily(m)).sort().join('|'),members:parts.map(m=>m.id),resource_solution:parts.some(m=>m.resource_solution),sacrifice:parts.flatMap(m=>m.sacrifice??[]),changes});coverage.merged++;}
  catch(e){coverage.conflict.push({members:parts.map(m=>m.id),reason:e.message});}
 };
 for(let i=0;i<representatives.length;i++)for(let j=i+1;j<representatives.length;j++)add([representatives[i],representatives[j]]);
 const remedies=representatives.filter(m=>m.resource_solution||moveFamily(m).startsWith('reservation-'));
 const consumers=representatives.filter(m=>['auras','supports','item'].includes(m.kind));
 // Three-operation resource packages are bounded independently of the ordinary pair quota.
 for(const remedy of remedies)for(const consumer of consumers)for(const third of representatives.filter(m=>m.kind==='item'||m.kind==='supports'||m.kind==='mastery').slice(0,6))if(new Set([remedy,consumer,third]).size===3)add([remedy,consumer,third]);
 // Joint construction: route, socket payload and enabling equipment are one PoB edit.
 // Existing merger rejects conflicting node/item allocations; no nested cluster replay claim.
 const routes=representatives.filter(m=>m.kind==='tree'),payloads=representatives.filter(m=>['jewel','cluster'].includes(m.kind)),equipment=representatives.filter(m=>m.kind==='item');
 let jointAttempted=0;
 for(const route of routes)for(const payload of payloads)for(const item of equipment){
  if(jointAttempted>=jointLimit)continue;jointAttempted++;add([route,payload,item]);
 }
 coverage.joint_construction={attempted:jointAttempted,quota:jointLimit,pool:routes.length*payloads.length*equipment.length,omitted:Math.max(0,routes.length*payloads.length*equipment.length-jointAttempted),scope:'existing legal route + ordinary jewel or unoccupied cluster + equipment; full PoB evaluation required',...(jointLimit?{}:{disabled:'E0: off until E4 measures it'})};
 coverage.omitted??=[];for(const [family,b] of families)if(b.length>3)coverage.omitted.push({pool:'package_members:'+family,reason:'representative_quota',count:b.length-3});
 return out;
}

export function itemProposalScore(candidate,axes,family,hints=new Map()){
 const text=candidate.changes.replace_items?.[0]?.text??'';
 let magnitude=0;
 for(const line of text.split('\n')){const v=nodeValue(line,axes,{family}).value;if(v<=0)continue;const n=(line.match(/[+-]?\d+(?:\.\d+)?/g)??[]).map(Number).filter(n=>n>0);magnitude+=v*(1+Math.log1p(Math.min(500,n.length?Math.max(...n):0)))/5;}
 return magnitude+Math.min(3,hints.get(candidate.generated?.name)??0);
}
export function proposeBuildMoves({file,run,gems,axes=broadAxes,round=0,limit=16,maxDistance=14,allowUnpriced=true,cards=[],rares=false,rareCoverage=null,mainSkills=false,coverage={}}){
 const build=readBuild(file),t=loadTree(),cls=t.classes.find(c=>c.name===build.class),allocated=new Set([...build.allocated].map(Number));
 const main=build.groups.find(g=>g.index===build.main_socket_group),active=main?.gems.find(g=>!gems.get(g.skill_id)?.is_support);
 const family=gems.get(active?.skill_id)?.types?.includes('Attack')?'attack':gems.get(active?.skill_id)?.types?.includes('Minion')?'minion':'caster';
 const unspent=Math.max(0,(run.budget?.passive_available??0)-(run.budget?.passive_used??0));
 const leaves=[...allocated].map(id=>t.nodes.get(id)).filter(n=>n&&!n.ascendancy&&['normal','notable'].includes(n.type)&&[...n.links].filter(id=>allocated.has(id)).length===1);
 const removals=[null,...leaves.slice(round%Math.max(1,leaves.length)).slice(0,4)];
 const moves=[];
 const ascName=[...allocated].map(id=>t.nodes.get(id)).find(n=>n?.ascendancy&&cls.ascendancies.some(a=>a.id===n.ascendancy||a.name===n.ascendancy))?.ascendancy;
 if(ascName){
  const ascLeaves=[...allocated].map(id=>t.nodes.get(id)).filter(n=>n?.ascendancy===ascName&&n.type==='notable'&&[...n.links].filter(id=>allocated.has(id)).length===1);
  for(const remove of [null,...ascLeaves]){
   const removedAsc=new Set();let cursor=remove,previous=null;
   while(cursor){removedAsc.add(cursor.id);const next=[...cursor.links].filter(id=>allocated.has(id)&&id!==previous&&!removedAsc.has(id)).map(id=>t.nodes.get(id));if(next.length!==1||next[0]?.type!=='normal'||next[0].ascendancy!==ascName)break;previous=cursor.id;cursor=next[0];if([...cursor.links].filter(id=>allocated.has(id)).length>2)break;}
   const remain=new Set([...allocated].filter(id=>!removedAsc.has(id)));
   const routes=allocationRoutes(t,rootsFor(t,cls,remain,ascName),remain);
   const left=Math.max(0,(run.budget?.ascendancy_available??8)-(run.budget?.ascendancy_used??8))+removedAsc.size;
   for(const n of [...t.nodes.values()].filter(n=>n.ascendancy===ascName&&n.type==='notable'&&!allocated.has(n.id))){
    // PoB deallocation also removes prerequisite small nodes when necessary; the whole build checks the shared budget.
    const d=routes.dist.get(n.id);if(d==null||d>left)continue;
    const root=[...removedAsc].at(-1);moves.push({id:`asc-${root??0}-${n.id}`,kind:'ascendancy',resource:'ascendancy',changes:{tree:{...(root?{deallocate:[root]}:{}),allocate:[n.id]}}});
   }
  }
 }
 const transferCoverage={omitted:[]};
 let clusters=[];if(allowUnpriced)try{const all=clusterCandidates({valueOf:s=>nodeValue(s,axes,{family}).value,notableStats:name=>[...t.nodes.values()].find(n=>n.name===name)?.stats??[]});clusters=[...all.slice(0,2),...all.filter(c=>/reservation|mana/i.test(c.enchant.join(' '))).slice(0,2)].map(c=>({...c,text:clusterText(c)}));}catch(e){transferCoverage.omitted.push({pool:'clusters',reason:e.message});}
 moves.push(...pointTransfers({t,cls,allocated,masteries:build.masteries,jewels:build.jewels,unspent,scoreNode:stats=>nodeValue(stats,axes,{family}).value,jewelOptions:allowUnpriced?ordinaryJewelTexts(axes,family):[],clusters,round,coverage:transferCoverage}));
 coverage.transfers=transferCoverage;
 if(allowUnpriced)try{const pool=generateSupportCandidates({file,excludeAwakened:true,limit:8});moves.push(...pool.candidates.filter(c=>!/^(Spell Totem|Ballista Totem|Trap$|Blastchain Mine|High-Impact Mine|Cast On|Cast when)/i.test(c.generated?.support??'')).map(c=>({...c,kind:'supports',resource:'supports'})));}catch{}
 if(allowUnpriced){
  const hints=new Map();for(const card of cards.filter(c=>c.features?.ascendancy===build.ascendancy))for(const unique of card.features?.uniques??[]){const name=typeof unique==='string'?unique:unique.name;if(name)hints.set(name,(hints.get(name)??0)+1);}
  for(const slot of ['Amulet','Belt','Helmet','Weapon 1','Body Armour'])try{
   const pool=generateUniqueCandidates({file,slot});
   const ranked=pool.candidates.filter(c=>!(/has no sockets/i.test(c.changes.replace_items[0].text)&&build.groups.some(g=>g.enabled&&g.slot===slot))).map(c=>({...c,proposal_score:itemProposalScore(c,axes,family,hints)})).sort((a,b)=>b.proposal_score-a.proposal_score||a.id.localeCompare(b.id));
   const selected=[...ranked.slice(0,2),...(ranked.length?[ranked[(round*17+7)%ranked.length]]:[])];
   moves.push(...selected.map(c=>({...c,kind:'item',resource:slot})));
  }catch{}
  try{moves.push(...generateAnointCandidates({file,limit:3}).candidates.map(c=>({...c,kind:'anoint',resource:'Amulet'})));}catch{}
  // Opt-in: bounded rare neighbours with explicit acquisition records. Stable
  // search and training keep their previous pool unless the caller asks.
  if(rares){const groupsForPackages=[],slots=[...build.slots].filter(([,t])=>isRareText(t)),n=Math.min(3,slots.length);for(const [slot,text] of slots.filter((x,i)=>(i-(round*n)%slots.length+slots.length)%slots.length<n)){ /* three rare slots per round, rotating */const r=rareVariants({text,slot,limit:2,offset:round,bench:1});rareCoverage?.push(r.coverage);moves.push(...r.variants);groupsForPackages.push({slot,variants:r.variants});}moves.push(...rarePackages(groupsForPackages,{limit:2}));}
  for(const [i,name] of ['Granite Flask','Jade Flask','Quartz Flask'].entries())moves.push({id:'flask-'+name,kind:'flask',resource:'Flask '+(i+2),changes:{replace_items:[{slot:'Flask '+(i+2),text:flaskText(name,true),active:true}]}});
  for(const group of build.groups.filter(g=>g.enabled&&!g.source&&g.index!==build.main_socket_group&&g.gems.some(x=>x.enabled&&gems.get(x.skill_id)?.types?.includes('Aura')))){
   for(const aura of group.gems.filter(x=>x.enabled&&gems.get(x.skill_id)?.types?.includes('Aura')))moves.push({id:'drop-aura-'+group.index+'-'+aura.index,kind:'auras',resource:'aura-'+group.index,proposal_family:'reservation-drop',changes:{skills:{groups:[{group:group.index,remove_gems:[aura.index]}]}}});
   const enlighten=group.gems.find(x=>x.name==='Enlighten');
   if(!enlighten||enlighten.level<4)moves.push({id:'enlighten-'+group.index,kind:'auras',resource:'enlighten-'+group.index,proposal_family:'reservation-enlighten',changes:{skills:{groups:[{group:group.index,...(enlighten?{replace_gems:[{gem:enlighten.index,name:'Enlighten',level:enlighten.level+1,quality:0}]}:{add_gems:[{name:'Enlighten',level:3,quality:0}]})}]}}});
  }
  const auraNames=['Determination','Grace','Discipline','Haste','Anger','Wrath','Hatred','Zealotry','Pride','Vitality','Clarity','Precision'];
  for(const group of build.groups.filter(g=>g.enabled&&!g.source&&g.index!==build.main_socket_group))for(const original of group.gems.filter(g=>gems.get(g.skill_id)?.types?.includes('Aura'))){
   for(const name of auraNames.filter(name=>!build.groups.some(g=>g.enabled&&g.gems.some(x=>x.enabled&&x.name===name)))){
    const gem=[...gems.values()].find(g=>g.name===name&&!g.is_support);if(!gem)continue;
    moves.push({id:`aura-${group.index}-${original.index}-${name}`,kind:'auras',resource:'aura-'+group.index,changes:{skills:{groups:[{group:group.index,replace_gems:[{gem:original.index,name,level:Math.min(20,gem.natural_max_level??20),quality:0}]}]}}});
   }
  }
 }
 const enabled=build.groups.filter(g=>g.enabled&&!g.source).map(g=>({label:g.label,slot:g.slot,main:g.index===build.main_socket_group,gems:g.gems.filter(x=>x.enabled).map(x=>({name:x.name,level:x.level,quality:x.quality}))}));
 const packed=packAuraGroups(enabled,gems);
 // Opt-in main-skill scope change inside one base: another enabled group with an active damage skill
 // becomes the main group (same gems and sockets, only the main flag moves). PoB measures the result.
 if(mainSkills){const damaging=g=>g.gems.some(x=>{const t=[...gems.values()].find(y=>y.name===x.name&&!y.is_support)?.types??[];return (t.includes('Attack')||t.includes('Spell')||t.includes('Minion'))&&!t.some(k=>['Aura','Curse','Buff','Movement','Travel','Blink','Warcry','Guard'].includes(k));});
  for(const g of enabled.filter(g=>!g.main&&damaging(g)).slice(0,2))moves.push({id:'main-skill-'+g.label?.replace(/[^A-Za-z0-9]+/g,'')+'-'+enabled.indexOf(g),kind:'main-skill',resource:'skills',changes:{skills:{remove_groups:build.groups.filter(x=>!x.source).map(x=>x.index),add_groups:enabled.map((x,i)=>({...x,label:x.label||('Group '+(i+1)),main:x===g}))}}});}
 if(packed.length<enabled.length)moves.push({id:'shared-enlighten',kind:'auras',resource:'skills',changes:{skills:{remove_groups:build.groups.filter(g=>!g.source).map(g=>g.index),add_groups:packed}}});
 for(const group of build.groups.filter(g=>g.enabled&&!g.source&&g.index!==build.main_socket_group))
  moves.unshift({id:'simplify-group-'+group.index,kind:'simplification',resource:'skills',changes:{skills:{remove_groups:[group.index]}}});
 // Dependent removals as one operation: every auxiliary group at once (fewest buttons) and, when there
 // are several, the two auxiliary groups together. PoB measures the whole result; nothing is assumed cheaper.
 const aux=build.groups.filter(g=>g.enabled&&!g.source&&g.index!==build.main_socket_group).map(g=>g.index);
 if(aux.length>=2)moves.push({id:'simplify-groups-'+aux.slice(0,2).join('-'),kind:'simplification',resource:'skills',changes:{skills:{remove_groups:aux.slice(0,2)}}});
 if(aux.length>=3)moves.push({id:'simplify-all-auxiliary',kind:'simplification',resource:'skills',changes:{skills:{remove_groups:aux}}});
 if(active?.level>1)moves.unshift({id:'simplify-main-level',kind:'downgrade',resource:'skills',changes:{skills:{groups:[{group:main.index,replace_gems:[{gem:active.index,name:active.name,level:active.level-1,quality:active.quality}]}]}}});
 coverage.generated=moves.length;coverage.omitted??=[];
 if(!allowUnpriced)coverage.omitted.push({pool:'paid_items_supports_auras_jewels_clusters',reason:'complete_price_ledger_unavailable'});
 coverage.omitted.push(...transferCoverage.omitted,{pool:'occupied_cluster_reconfiguration',reason:'dynamic_cluster_point_replay_not_implemented'},{pool:'bloodline_exchange',reason:'not_implemented'});
 const paired=dependentPackages(moves,{round,coverage});
 const reservationDeficit=run.output?.ManaUnreserved<run.output?.ManaCost;
 const resourcePool=[...moves,...paired].filter(m=>m.resource_solution||moveFamily(m).startsWith('reservation-'));
 const pools=[resourcePool,paired,moves];if(!reservationDeficit)pools.push(pools.shift());
 const selected=[],chosen=new Set();let offset=0;
 while(selected.length<limit&&offset<limit){let progress=false;for(const pool of pools){const candidate=familyQuota(pool,offset+1,round)[offset];if(candidate&&!chosen.has(candidate.id)&&selected.length<limit){selected.push(candidate);chosen.add(candidate.id);progress=true;}}offset++;if(!progress&&offset>=Math.max(...pools.map(p=>p.length)))break;}
 coverage.reservation_deficit=reservationDeficit;
 coverage.pruned_by_quota=moves.length+paired.length-selected.length;
 coverage.selected=selected.map(m=>({id:m.id,family:moveFamily(m)}));return selected;
}

export function plannedGroups(build,changes){
 const groups=build.groups.filter(g=>g.enabled&&!g.source&&!changes.skills?.remove_groups?.includes(g.index)).map(g=>({...g,main:g.index===build.main_socket_group,gems:g.gems.filter(x=>x.enabled).map(x=>({...x}))}));
 for(const edit of changes.skills?.groups??[]){const g=groups.find(g=>g.index===edit.group);if(!g)continue;for(const x of edit.replace_gems??[]){const index=g.gems.findIndex(y=>y.index===x.gem);if(index>=0)g.gems[index]={...g.gems[index],...x};}g.gems=g.gems.filter(x=>!edit.remove_gems?.includes(x.index));g.gems.push(...(edit.add_gems??[]));}
 groups.push(...(changes.skills?.add_groups??[]));
 return groups;
}

export function normaliseChanges(file,changes,gems,{preservePhysicalSockets=false}={}){
 const build=readBuild(file),replace=new Map((changes.replace_items??[]).map(x=>[x.slot,{...x}]));
 const groups=plannedGroups(build,changes);
 // Since 3.29 colour does not restrict gems: only a known gem is needed to count its socket (audit #3).
 const names=new Set([...gems.values()].map(g=>g.name));
 if(groups.some(g=>g.gems.some(x=>!names.has(x.name))))throw Error('Cannot count sockets of an unknown gem');
 const issues=socketGroupIssues(groups,{items:new Map([...build.slots,...[...replace].filter(([,r])=>r.text).map(([slot,r])=>[slot,r.text])])});if(issues.length)throw Error(issues.map(x=>x.code).join(','));
 for(const plan of physicalSocketPlans(groups,gems)){
  const text=replace.get(plan.slot)?.text??build.slots.get(plan.slot);if(!text)throw Error('No socket item: '+plan.slot);
  if(/has no sockets/i.test(text))throw Error('Item forbids sockets: '+plan.slot);
  if(preservePhysicalSockets){
   if(replace.has(plan.slot)&&JSON.stringify(parsePhysicalSockets(text))!==JSON.stringify(parsePhysicalSockets(build.slots.get(plan.slot))))throw Error('Monetary search cannot change physical sockets without a delivered quote');
   continue;
  }
  const next=socketedItemText(text,plan.sockets);if(next!==text||replace.has(plan.slot))replace.set(plan.slot,{...replace.get(plan.slot),slot:plan.slot,text:next});
 }
 if(preservePhysicalSockets){
  const check=physicalSocketCheck({...build,groups:groups.map((g,i)=>({...g,index:i+1,enabled:true})),slots:new Map([...build.slots,...[...replace].map(([slot,r])=>[slot,r.text])])});
  if(check.status!=='pass')throw Error('Monetary search cannot establish physical sockets: '+check.issues.map(i=>i.code).join(','));
 }
 return {...changes,...(replace.size?{replace_items:[...replace.values()]}:{})};
}
// Describe the actual calculated XML, independently of which proposal produced it.
export function architectureOf(build,run,t){
 const selected=[...build.allocated].map(id=>t.nodes.get(Number(id))).filter(Boolean);
 const main=build.groups.find(g=>g.index===build.main_socket_group);
 const uniqueNames=[...build.slots.values()].filter(text=>/^Rarity: UNIQUE$/im.test(text)).map(text=>text.split(/\r?\n/)[1]).sort();
 const descriptor={class:build.class,ascendancy:build.ascendancy,main:main?.gems.filter(g=>g.enabled).map(g=>g.name)??[],keystones:selected.filter(n=>n.type==='keystone').map(n=>n.id).sort((a,b)=>a-b),topology:[...new Set(selected.filter(n=>n.type==='notable'&&!n.ascendancy).map(n=>n.group))].sort((a,b)=>a-b),masteries:build.masteries.map(m=>m.effect).sort((a,b)=>a-b),uniques:uniqueNames,resources:{auras:build.groups.filter(g=>g.enabled).flatMap(g=>g.gems.filter(x=>x.enabled&&/Enlighten|Clarity|Precision|Vitality|Discipline|Determination|Grace|Zealotry|Wrath|Anger|Hatred|Pride|Haste/.test(x.name)).map(x=>x.name)).sort(),mana_sustain:run.output?.ManaRegen==null?'unknown':valuesOf(run.output,run.minion_output).mana==null?'unknown':valuesOf(run.output,run.minion_output).mana<0?'deficit':'nonnegative'}};
 return {key:canonicalChanges(descriptor),descriptor};
}

function stateValid(run){const v=valuesOf(run.output,run.minion_output),o=run.output??{};return !run.skill_disabled_reason&&[v.dps,v.ehp,v.maxhit].every(Number.isFinite)&&v.dps>0&&!(run.engine_warnings??[]).some(w=>/do not meet|too many gems|not enough sockets/i.test(w))&&(run.budget?.passive_used??0)<=(run.budget?.passive_available??Infinity)&&(run.budget?.ascendancy_used??0)<=(run.budget?.ascendancy_available??8)&&!(run.budget?.disconnected_nodes?.length)&&!(o.ManaUnreserved<0)&&!((o.ManaCostPayablePool??o.ManaUnreserved)!=null&&o.ManaCost!=null&&(o.ManaCostPayablePool??o.ManaUnreserved)<o.ManaCost);}
// An invalid seed may supply proposals, but is never made an accepted/final state by this flag.
export function reservationRepairSource(run){const o=run.output??{},b=run.budget??{};return Number.isFinite(o.ManaCostPayablePool??o.ManaUnreserved)&&Number.isFinite(o.ManaCost)&&((o.ManaCostPayablePool??o.ManaUnreserved)<o.ManaCost||o.ManaUnreserved<0)&&!run.skill_disabled_reason&&!(run.engine_warnings??[]).some(w=>/do not meet|too many gems|not enough sockets/i.test(w))&&!(b.disconnected_nodes?.length)&&(b.passive_used??Infinity)<=(b.passive_available??-Infinity)&&(b.ascendancy_used??Infinity)<=(b.ascendancy_available??8);}

export function selectStressAlternative(candidates,check,limit){
 const attempts=[];let selected=null;
 for(const candidate of candidates.slice(0,limit)){const result=check(candidate);attempts.push({key:candidate.key,blocked:result.blocked});if(!result.blocked.length){selected={candidate,...result};break;}}
 return {selected,attempts,omitted:Math.max(0,candidates.length-attempts.length)};
}

export function searchBuild({file,out,budgetCalcs=64,width=4,rounds=4,mode='beam',scenario='sustained',gems=new Map(),axes=broadAxes,seeds=[],keep=0.97,maxChaos=null,onStep=()=>{},cards=readCards(),metric='balanced'}){
 if(!Number.isInteger(budgetCalcs)||budgetCalcs<6)throw Error('Search budget must be an integer >= 6');
 if(!['beam','greedy'].includes(mode)||!Number.isInteger(width)||width<1||width>8||!Number.isInteger(rounds)||rounds<1||rounds>8)throw Error('Invalid search mode/width/rounds');
 if(maxChaos!=null&&(!Number.isFinite(maxChaos)||maxChaos<0))throw Error('Invalid monetary budget');
 if(!['balanced','dps','ehp'].includes(metric))throw Error('Invalid search metric');
 const sourceBuild=readBuild(file),sourceMain=sourceBuild.groups.find(g=>g.index===sourceBuild.main_socket_group),scope=sourceMain?.gems.filter(g=>!gems.get(g.skill_id)?.is_support).map(g=>g.name).join('|');
 for(const seed of seeds){const b=readBuild(seed),main=b.groups.find(g=>g.index===b.main_socket_group);if(b.class!==sourceBuild.class||b.ascendancy!==sourceBuild.ascendancy||b.level!==sourceBuild.level||main?.gems.filter(g=>!gems.get(g.skill_id)?.is_support).map(g=>g.name).join('|')!==scope)throw Error('Seed must match class, ascendancy, level and main skill scope');}
 const directory=path.resolve(out??path.join(projectRoot,'research/lab/design-search',Date.now().toString()));fs.mkdirSync(directory,{recursive:true});
 const stressCandidates=Math.min(3,Math.max(1,Math.floor((budgetCalcs-3)/4))),stressReserve=3+2*stressCandidates;
 const history=[],proposalCoverage=[],runId=randomUUID();let firstRun;
 const evaluate=(parent,move,n)=>{
  const input=parent?.file??path.resolve(move.file);let changes=parent?move.changes:{};
  if(!parent&&firstRun){const {root}=decodeBuild(fs.readFileSync(input)),inputs=root.Config?.Input??[];const author={};for(const x of Array.isArray(inputs)?inputs:[inputs])if(x.name)author[x.name]=x.boolean!=null?x.boolean==='true':x.number!=null?Number(x.number):x.string;changes={config:{...neutralConfig(author,firstRun.config??{}).config,customMods:firstRun.config?.customMods??''}};}
  const xml=path.join(directory,`${runId}-state-${n}.xml`),run=runPob({input:fs.readFileSync(input),scenario,changes,saveXml:xml});
  firstRun??=run;
  const beforeUnparsed=new Set((firstRun.unparsed_item_modifiers??[]).map(x=>JSON.stringify(x)));
  const unknown=(run.unparsed_item_modifiers??[]).filter(x=>!beforeUnparsed.has(JSON.stringify(x))&&!(/^Flask \d/.test(x.slot??'')&&/^Used when /.test(x.line??'')));
  const values=measured(run),policy=stateValid(run)&&Number.isFinite(values.dps)&&!unknown.length;
  const snapshot=calculatedState({xml:fs.readFileSync(xml,'utf8'),run,scenario,parent:parent?.snapshot,accepted:policy});
  const admissible=policy&&snapshot.validation.valid,valid=admissible&&['FireResist','ColdResist','LightningResist'].every(k=>(firstRun.output?.[k]??0)<75||(run.output?.[k]??0)>=75);
  const architecture=architectureOf(readBuild(xml),run,loadTree());
  return {key:snapshot.key,snapshot,file:xml,run,values,valid,admissible,architecture:architecture.key,architecture_descriptor:architecture.descriptor,repair_source:!parent&&!unknown.length&&reservationRepairSource(run),source:move.file??null};
 };
 const result=beamSearch({seeds:[{file:path.resolve(file)},...(maxChaos==null?seeds:[]).map(file=>({file:path.resolve(file)}))],evaluate,prepare:(parent,move)=>parent?{...move,changes:normaliseChanges(parent.file,move.changes,gems,{preservePhysicalSockets:maxChaos!=null})}:move,budget:budgetCalcs-stressReserve,width,rounds,mode,metric,keep,onStep:({used,state})=>{history.push({used,key:state.key,values:state.values,valid:state.valid});onStep({used,budget:budgetCalcs,values:state.values});},propose:(state,round,limit)=>{const coverage={parent:state.key,round};proposalCoverage.push(coverage);return proposeBuildMoves({file:state.file,run:state.run,gems,axes,cards,round,limit,allowUnpriced:maxChaos==null,coverage});}});
 // Baseline stress scenarios, bounded candidate checks and exact replay have a reserved budget.
 const off=state=>{const b=readBuild(state.file);return runPob({input:fs.readFileSync(state.file),scenario,changes:{replace_items:[...b.slots].filter(([slot])=>/^Flask \d/.test(slot)).map(([slot,text])=>({slot,text,active:false}))}});};
 const unbuffed=state=>runPob({input:fs.readFileSync(state.file),scenario:'unbuffed'});
 const baselineOff=off(result.start),baselineUnbuffed=unbuffed(result.start);
 let stressUsed=2,selected=result.start,bestOff=baselineOff,bestUnbuffed=baselineUnbuffed;
 const stressAttempts=[],stressBlocked=[],unbuffedBlocked=[];
 const candidates=result.archive.filter(s=>s!==result.start&&s.valid!==false&&objective(s.values,result.start.values,metric)>0&&!feasible(s.values,result.start.values,{keep}).length).sort((a,b)=>objective(b.values,result.start.values,metric)-objective(a.values,result.start.values,metric));
 const stressSelection=selectStressAlternative(candidates,candidate=>{
  const flask=off(candidate),plain=unbuffed(candidate);stressUsed+=2;
  const blocked=[...feasible(measured(flask),measured(baselineOff),{keep}),...feasible(measured(plain),measured(baselineUnbuffed),{keep}).map(x=>'unbuffed: '+x)];
  if(!stateValid(flask)||!stateValid(plain))blocked.push('invalid stress state');
  return {blocked,flask,plain};
 },stressCandidates);
 stressAttempts.push(...stressSelection.attempts);
 if(stressSelection.selected){selected=stressSelection.selected.candidate;bestOff=stressSelection.selected.flask;bestUnbuffed=stressSelection.selected.plain;}
 const exported=verifyStateExport({state:selected.snapshot,expectedRun:selected.run,scenario,xml:fs.readFileSync(selected.file,'utf8')});
 selected={...selected,run:exported.run,values:measured(exported.run),valid:selected.valid&&exported.valid,snapshot:exported.state};
 atomicJson(path.join(directory,'result-state.json'),exported.state);
 const report={schema:1,analysis:'bounded_joint_search',mode,budget:{limit:budgetCalcs,used:result.used+2,scope:'Whole-build PoB evaluation requests including initial seeds and two flask-off checks; failed evaluations count'},start:result.start.values,end:selected.values,gain:objective(selected.values,result.start.values),result_xml:path.relative(projectRoot,selected.file).replaceAll('\\','/'),pareto:result.pareto.map(s=>({values:s.values,xml:path.relative(projectRoot,s.file).replaceAll('\\','/')})),scenario,flasks_off:{baseline:valuesOf(baselineOff.output,baselineOff.minion_output),candidate:valuesOf(bestOff.output,bestOff.minion_output),blocked:stressBlocked},history,errors:result.errors,visited:result.archive.map(s=>({key:s.key,parent:s.parent,move:s.move,kind:s.kind,values:s.values,valid:s.valid,architecture:s.architecture_descriptor??null})),pricing:{limit_chaos:maxChaos,mode:maxChaos==null?'unpriced exploration; no affordability claim':'paid candidates omitted because a complete purchase-price ledger is unavailable'},limitations:['Bounded search, not a global optimum','One selected skill scope and frozen scenario per run','Candidate preselection is heuristic; every retained score is PoB','Flask uptime and acquisition cost are not established by PoB']};
 report.coverage={...result.coverage,proposals:proposalCoverage};report.stress_attempts=stressAttempts;report.stress_omitted=stressSelection.omitted;report.budget.used=result.used+stressUsed+1;report.budget.scope='Whole-build PoB requests including seeds, baseline stress, bounded stress alternatives and exact XML replay; failed evaluations count';
 report.result_state=path.relative(projectRoot,path.join(directory,'result-state.json')).replaceAll('\\','/');
 report.export_verification={valid:exported.valid,differences:exported.differences,key:exported.state.key};
 report.unbuffed={baseline:measured(baselineUnbuffed),candidate:measured(bestUnbuffed),blocked:unbuffedBlocked};
 report.dps_scope=damageOf(selected.run.output??{},null,selected.run.minion_output).scope??null;
 report.pareto_scope='Main scenario only; listed alternatives are not all stress-accepted';
 report.result_valid=selected.valid;report.start_valid=result.start.valid;report.result_calculation_id=selected.run.calculation_id;
 report.metric=metric;report.gain=objective(selected.values,result.start.values,metric);
 atomicJson(path.join(directory,'report.json'),report);Object.defineProperty(report,'resultRun',{value:selected.run});return report;
}
export function searchCommand(args,gems){const {positional,options}=flags(args,['out','budget-calcs','width','rounds','mode','scenario','max-chaos','seeds','metric'],[]);if(!positional[1])throw Error('Use design search <xml>');return searchBuild({file:path.resolve(positional[1]),out:options.out,budgetCalcs:Number(options['budget-calcs']??64),width:Number(options.width??4),rounds:Number(options.rounds??4),mode:options.mode??'beam',metric:options.metric??'balanced',seeds:options.seeds?options.seeds.split(',').map(f=>path.resolve(f.trim())):[],scenario:options.scenario??'sustained',maxChaos:options['max-chaos']==null?null:Number(options['max-chaos']),gems});}
