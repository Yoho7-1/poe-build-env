import {physicalSocketCheck,parsePhysicalSockets} from './physical-sockets.mjs';
// Bounded, deterministic joint search. Every score is a whole-build PoB calculation;
// heuristics only propose moves. Intermediate states are never published as accepted builds.
import fs from 'node:fs';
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

const measured=run=>({...valuesOf(run.output,run.minion_output),dps:damageOf(run.output??{},null,run.minion_output).best_dps??null});
const broadAxes=[{axis:'offence',pattern:/damage|attack speed|cast speed|critical strike/i,weight:1},{axis:'pool',pattern:/maximum Life|maximum Energy Shield/i,weight:1},{axis:'defence',pattern:/resistance|block|suppression|armour|evasion/i,weight:0.7},{axis:'resource',pattern:/mana|reservation/i,weight:0.5}];
export function dominates(a,b){return ['dps','ehp','maxhit'].every(k=>a[k]>=b[k])&&['dps','ehp','maxhit'].some(k=>a[k]>b[k]);}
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
export function beamSearch({seeds,evaluate,propose,budget=64,width=4,rounds=4,mode='beam',metric='balanced',keep=0.97,onStep=()=>{}}){
 let used=0;const archive=[],seen=new Set(),errors=[];
 const assess=(parent,move)=>{
  if(used>=budget)return null;used++;
  try{const state=evaluate(parent,move,used);if(!state||state.error){errors.push({move:move?.id,error:state?.error??'no result'});return null;}
   if(seen.has(state.key))return null;seen.add(state.key);
   state.parent=parent?.key??null;state.move=move?.id??'seed';state.kind=move?.kind??'seed';archive.push(state);onStep({used,state});return state;
  }catch(e){if(e.stopped)throw e;errors.push({move:move?.id,error:e.message});return null;}
 };
 for(const seed of seeds){if(used>=budget)break;assess(null,seed);}
 const start=archive[0];if(!start)throw Error('No valid initial state: '+errors.map(e=>e.error).join('; '));
 const finalOK=s=>s.valid!==false&&!feasible(s.values,start.values,{keep}).length;
 const rank=s=>objective(s.values,start.values,metric);
 let frontier=archive.filter(s=>s.admissible!==false).slice(0,mode==='greedy'?1:width);
 for(let round=0;round<rounds&&used<budget&&frontier.length;round++){
  const children=[];
  for(const parent of frontier){
   const quota=Math.max(1,Math.floor((budget-used)/Math.max(1,frontier.length*(rounds-round))));
   const moves=propose(parent,round,quota);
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
  for(const s of ranked)if(!kinds.has(s.kind)&&next.length<Math.max(1,width-1)){next.push(s);kinds.add(s.kind);}
  const exploratory=children.filter(s=>!next.includes(s)&&rank(s)<rank(start)).sort((a,b)=>rank(b)-rank(a))[0]??children.find(s=>!next.includes(s)&&!kinds.has(s.kind));
  if(exploratory&&next.length<width)next.push(exploratory);
  for(const s of ranked)if(!next.includes(s)&&next.length<width)next.push(s);
  frontier=next;
 }
 const accepted=archive.filter(finalOK).sort((a,b)=>rank(b)-rank(a)||a.key.localeCompare(b.key));
 return {start,best:accepted[0]??start,pareto:paretoStates(accepted),archive,errors,used,budget,mode};
}

function diversifyMoves(list,limit){const buckets=new Map(),seen=new Set();for(const c of list){if(seen.has(c.id))continue;seen.add(c.id);if(!buckets.has(c.kind))buckets.set(c.kind,[]);buckets.get(c.kind).push(c);}const out=[];while(out.length<limit&&[...buckets.values()].some(b=>b.length))for(const bucket of buckets.values())if(bucket.length&&out.length<limit)out.push(bucket.shift());return out;}
export function itemProposalScore(candidate,axes,family,hints=new Map()){
 const text=candidate.changes.replace_items?.[0]?.text??'';
 let magnitude=0;
 for(const line of text.split('\n')){const v=nodeValue(line,axes,{family}).value;if(v<=0)continue;const n=(line.match(/[+-]?\d+(?:\.\d+)?/g)??[]).map(Number).filter(n=>n>0);magnitude+=v*(1+Math.log1p(Math.min(500,n.length?Math.max(...n):0)))/5;}
 return magnitude+Math.min(3,hints.get(candidate.generated?.name)??0);
}
export function proposeBuildMoves({file,run,gems,axes=broadAxes,round=0,limit=16,maxDistance=14,allowUnpriced=true,cards=[],rares=false,rareCoverage=null,mainSkills=false}){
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
 for(const leaf of removals){
  const removed=new Set();let current=leaf,previous=null;
  const wanted=round%2?6:3;
  while(current&&removed.size<wanted){removed.add(current.id);const next=[...current.links].filter(id=>allocated.has(id)&&id!==previous&&!removed.has(id)).map(id=>t.nodes.get(id));if(next.length!==1||!['normal','notable'].includes(next[0]?.type)||next[0].ascendancy)break;previous=current.id;current=next[0];if([...current.links].filter(id=>allocated.has(id)).length>2)break;}
  const remain=new Set([...allocated].filter(id=>!removed.has(id))),connected=connectedSet(t,cls.start,remain);
  const routes=allocationRoutes(t,rootsFor(t,cls,connected,null),connected);
  const freed=[...allocated].filter(id=>!connected.has(id)&&!t.nodes.get(id)?.ascendancy&&t.nodes.get(id)?.type!=='mastery').length;
  const targets=[...t.nodes.values()].filter(n=>!allocated.has(n.id)&&!n.ascendancy&&n.eligibility==='tree_defined'&&['notable','keystone'].includes(n.type)).map(n=>({n,d:routes.dist.get(n.id),v:nodeValue(n.stats,axes,{family}).value})).filter(x=>x.d>0&&x.d<=Math.min(maxDistance,unspent+freed));
  const ordered=targets.sort((a,b)=>(b.v/(b.d**(round%2?0.5:1)))-(a.v/(a.d**(round%2?0.5:1)))||a.n.id-b.n.id);
  const picks=[...ordered.slice(0,2),...ordered.filter(x=>x.d>=5).slice(0,2),...ordered.filter(x=>x.n.type==='keystone').slice(0,1)];
  for(const x of picks){const root=[...removed].at(-1);moves.push({id:`tree-${root??0}-${x.n.id}`,kind:'tree',resource:'tree',band:x.d>=5?'far':'near',changes:{tree:{...(root?{deallocate:[root]}:{}),allocate:[x.n.id]}}});}
 }
 const groups=new Set([...allocated].map(id=>t.nodes.get(id)).filter(n=>n?.type==='notable').map(n=>n.group));
 const effects=new Set(build.masteries.map(m=>m.effect)),mastered=new Set(build.masteries.map(m=>m.node));
 if(unspent>0)for(const n of [...t.nodes.values()].filter(n=>n.type==='mastery'&&groups.has(n.group)&&!mastered.has(n.id)))for(const e of n.mastery_effects??[])if(!effects.has(e.effect))moves.push({id:`mastery-${n.id}-${e.effect}`,kind:'mastery',resource:'mastery-'+n.id,changes:{tree:{masteries:[...build.masteries,{node:n.id,effect:e.effect}]}}});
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
  const routes=allocationRoutes(t,rootsFor(t,cls,allocated,null),allocated);
  const sockets=[...t.nodes.values()].filter(n=>n.type==='jewel_socket'&&(allocated.has(n.id)||(routes.dist.get(n.id)??Infinity)<=unspent)).sort((a,b)=>(allocated.has(a.id)?0:routes.dist.get(a.id))-(allocated.has(b.id)?0:routes.dist.get(b.id))).slice(0,2);
  for(const socket of sockets){const tree=allocated.has(socket.id)?{}:{tree:{allocate:[socket.id]}};for(const j of ordinaryJewelTexts(axes,family))moves.push({id:'jewel-'+socket.id+'-'+j.base,kind:'jewel',resource:'jewel-'+socket.id,changes:{...tree,jewels:[{node:socket.id,text:j.text}]}});
   const clusters=clusterCandidates({valueOf:s=>nodeValue(s,axes,{family}).value,notableStats:name=>[...t.nodes.values()].find(n=>n.name===name)?.stats??[]}).slice(0,2);
   for(const c of clusters)if(c.points+(routes.dist.get(socket.id)??0)<=unspent)moves.push({id:'cluster-'+socket.id+'-'+c.name,kind:'cluster',resource:'jewel-'+socket.id,changes:{...tree,jewels:[{node:socket.id,text:clusterText(c),allocate:c.notables.map(n=>n.name)}]}});
  }
  for(const [i,name] of ['Granite Flask','Jade Flask','Quartz Flask'].entries())moves.push({id:'flask-'+name,kind:'flask',resource:'Flask '+(i+2),changes:{replace_items:[{slot:'Flask '+(i+2),text:flaskText(name,true),active:true}]}});
  const auraNames=['Determination','Grace','Discipline','Haste','Anger','Wrath','Hatred','Zealotry','Pride','Vitality','Clarity','Precision'];
  for(const group of build.groups.filter(g=>g.enabled&&!g.source&&g.index!==build.main_socket_group))for(const original of group.gems.filter(g=>gems.get(g.skill_id)?.types?.includes('Aura'))){
   for(const name of auraNames.filter(name=>!build.groups.some(g=>g.enabled&&g.gems.some(x=>x.enabled&&x.name===name))).slice(round%3,round%3+3)){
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
 const singles=diversifyMoves(moves,Math.max(limit,12));
 return diversifyMoves([...singles.slice(0,Math.ceil(limit/2)),...packages(singles,Math.ceil(limit/2)),...singles],limit);
}

export function normaliseChanges(file,changes,gems,{preservePhysicalSockets=false}={}){
 const build=readBuild(file),replace=new Map((changes.replace_items??[]).map(x=>[x.slot,{...x}]));
 const groups=build.groups.filter(g=>g.enabled&&!g.source&&!changes.skills?.remove_groups?.includes(g.index)).map(g=>({...g,main:g.index===build.main_socket_group,gems:g.gems.filter(x=>x.enabled).map(x=>({...x}))}));
 for(const edit of changes.skills?.groups??[]){const g=groups.find(g=>g.index===edit.group);if(!g)continue;for(const x of edit.replace_gems??[]){const index=g.gems.findIndex(y=>y.index===x.gem);if(index>=0)g.gems[index]={...g.gems[index],...x};}g.gems.push(...(edit.add_gems??[]));}
 groups.push(...(changes.skills?.add_groups??[]));
 const names=new Set([...gems.values()].filter(g=>g.colour).map(g=>g.name));
 if(groups.some(g=>g.gems.some(x=>!names.has(x.name))))throw Error('Cannot verify socket colours of an unknown gem');
 const issues=socketGroupIssues(groups);if(issues.length)throw Error(issues.map(x=>x.code).join(','));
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
function stateValid(run){const v=valuesOf(run.output,run.minion_output),o=run.output??{};return !run.skill_disabled_reason&&[v.dps,v.ehp,v.maxhit].every(Number.isFinite)&&v.dps>0&&!(run.engine_warnings??[]).some(w=>/do not meet|too many gems|not enough sockets/i.test(w))&&(run.budget?.passive_used??0)<=(run.budget?.passive_available??Infinity)&&(run.budget?.ascendancy_used??0)<=(run.budget?.ascendancy_available??8)&&!(run.budget?.disconnected_nodes?.length)&&!(o.ManaUnreserved!=null&&o.ManaCost!=null&&o.ManaUnreserved<o.ManaCost);}
export function searchBuild({file,out,budgetCalcs=64,width=4,rounds=4,mode='beam',scenario='sustained',gems=new Map(),axes=broadAxes,seeds=[],keep=0.97,maxChaos=null,onStep=()=>{},cards=readCards(),metric='balanced'}){
 if(!Number.isInteger(budgetCalcs)||budgetCalcs<6)throw Error('Search budget must be an integer >= 6');
 if(!['beam','greedy'].includes(mode)||!Number.isInteger(width)||width<1||width>8||!Number.isInteger(rounds)||rounds<1||rounds>8)throw Error('Invalid search mode/width/rounds');
 if(maxChaos!=null&&(!Number.isFinite(maxChaos)||maxChaos<0))throw Error('Invalid monetary budget');
 if(!['balanced','dps','ehp'].includes(metric))throw Error('Invalid search metric');
 const sourceBuild=readBuild(file),sourceMain=sourceBuild.groups.find(g=>g.index===sourceBuild.main_socket_group),scope=sourceMain?.gems.filter(g=>!gems.get(g.skill_id)?.is_support).map(g=>g.name).join('|');
 for(const seed of seeds){const b=readBuild(seed),main=b.groups.find(g=>g.index===b.main_socket_group);if(b.class!==sourceBuild.class||b.ascendancy!==sourceBuild.ascendancy||b.level!==sourceBuild.level||main?.gems.filter(g=>!gems.get(g.skill_id)?.is_support).map(g=>g.name).join('|')!==scope)throw Error('Seed must match class, ascendancy, level and main skill scope');}
 const directory=path.resolve(out??path.join(projectRoot,'research/lab/design-search',Date.now().toString()));fs.mkdirSync(directory,{recursive:true});
 const history=[],runId=randomUUID();let firstRun;
 const evaluate=(parent,move,n)=>{
  const input=parent?.file??path.resolve(move.file);let changes=parent?normaliseChanges(input,move.changes,gems,{preservePhysicalSockets:maxChaos!=null}):{};
  if(!parent&&firstRun){const {root}=decodeBuild(fs.readFileSync(input)),inputs=root.Config?.Input??[];const author={};for(const x of Array.isArray(inputs)?inputs:[inputs])if(x.name)author[x.name]=x.boolean!=null?x.boolean==='true':x.number!=null?Number(x.number):x.string;changes={config:{...neutralConfig(author,firstRun.config??{}).config,customMods:firstRun.config?.customMods??''}};}
  const xml=path.join(directory,`${runId}-state-${n}.xml`),run=runPob({input:fs.readFileSync(input),scenario,changes,saveXml:xml});
  firstRun??=run;
  const beforeUnparsed=new Set((firstRun.unparsed_item_modifiers??[]).map(x=>JSON.stringify(x)));
  const unknown=(run.unparsed_item_modifiers??[]).filter(x=>!beforeUnparsed.has(JSON.stringify(x))&&!(/^Flask \d/.test(x.slot??'')&&/^Used when /.test(x.line??'')));
  const values=measured(run),policy=stateValid(run)&&Number.isFinite(values.dps)&&!unknown.length;
  const snapshot=calculatedState({xml:fs.readFileSync(xml,'utf8'),run,scenario,parent:parent?.snapshot,accepted:policy});
  const admissible=policy&&snapshot.validation.valid,valid=admissible&&['FireResist','ColdResist','LightningResist'].every(k=>(firstRun.output?.[k]??0)<75||(run.output?.[k]??0)>=75);
  return {key:snapshot.key,snapshot,file:xml,run,values,valid,admissible,source:move.file??null};
 };
 const result=beamSearch({seeds:[{file:path.resolve(file)},...(maxChaos==null?seeds:[]).map(file=>({file:path.resolve(file)}))],evaluate,budget:budgetCalcs-5,width,rounds,mode,metric,keep,onStep:({used,state})=>{history.push({used,key:state.key,values:state.values,valid:state.valid});onStep({used,budget:budgetCalcs,values:state.values});},propose:(state,round,limit)=>proposeBuildMoves({file:state.file,run:state.run,gems,axes,cards,round,limit,allowUnpriced:maxChaos==null})});
 const best=result.best;
 // Independent stress scenario: all equipped flasks off. No re-labeling flask uptime as unconditional defence.
 const off=state=>{const build=readBuild(state.file);return runPob({input:fs.readFileSync(state.file),scenario,changes:{replace_items:[...build.slots].filter(([slot])=>/^Flask \d/.test(slot)).map(([slot,text])=>({slot,text,active:false}))}});};
 const baselineOff=off(result.start),bestOff=off(best);let selected=best;
 const stressBlocked=feasible(valuesOf(bestOff.output,bestOff.minion_output),valuesOf(baselineOff.output,baselineOff.minion_output),{keep});
 if(stateValid(baselineOff)&&!stateValid(bestOff))stressBlocked.push('Flask-off candidate is invalid');
 const unbuffed=state=>runPob({input:fs.readFileSync(state.file),scenario:'unbuffed'});
 const baselineUnbuffed=unbuffed(result.start),bestUnbuffed=unbuffed(best);
 const unbuffedBlocked=feasible(measured(bestUnbuffed),measured(baselineUnbuffed),{keep});
 if(stateValid(baselineUnbuffed)&&!stateValid(bestUnbuffed))unbuffedBlocked.push('Unbuffed candidate is invalid');
 stressBlocked.push(...unbuffedBlocked.map(x=>'unbuffed: '+x));
 if(stressBlocked.length)selected=result.start;
 const exported=verifyStateExport({state:selected.snapshot,expectedRun:selected.run,scenario,xml:fs.readFileSync(selected.file,'utf8')});
 selected={...selected,run:exported.run,values:measured(exported.run),valid:selected.valid&&exported.valid,snapshot:exported.state};
 atomicJson(path.join(directory,'result-state.json'),exported.state);
 const report={schema:1,analysis:'bounded_joint_search',mode,budget:{limit:budgetCalcs,used:result.used+2,scope:'Whole-build PoB evaluation requests including initial seeds and two flask-off checks; failed evaluations count'},start:result.start.values,end:selected.values,gain:objective(selected.values,result.start.values),result_xml:path.relative(projectRoot,selected.file).replaceAll('\\','/'),pareto:result.pareto.map(s=>({values:s.values,xml:path.relative(projectRoot,s.file).replaceAll('\\','/')})),scenario,flasks_off:{baseline:valuesOf(baselineOff.output,baselineOff.minion_output),candidate:valuesOf(bestOff.output,bestOff.minion_output),blocked:stressBlocked},history,errors:result.errors,visited:result.archive.map(s=>({key:s.key,parent:s.parent,move:s.move,kind:s.kind,values:s.values,valid:s.valid})),pricing:{limit_chaos:maxChaos,mode:maxChaos==null?'unpriced exploration; no affordability claim':'paid candidates omitted because a complete purchase-price ledger is unavailable'},limitations:['Bounded search, not a global optimum','One selected skill scope and frozen scenario per run','Candidate preselection is heuristic; every retained score is PoB','Flask uptime and acquisition cost are not established by PoB']};
 report.budget.used=result.used+5;report.budget.scope='Whole-build PoB requests including seeds, four stress checks and exact XML replay; failed evaluations count';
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
