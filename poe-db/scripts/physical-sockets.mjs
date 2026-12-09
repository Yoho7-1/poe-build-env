import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {dbRoot} from './workspace.mjs';
import {loadCatalog} from '../experiments/craft-lab/v2/catalog.mjs';
import {emptyItem} from '../experiments/craft-lab/v2/item.mjs';
import {maxSockets} from '../experiments/craft-lab/v2/sockets.mjs';
let colours,supports;
let catalog;
export function socketCapacity(text){
 try{
  const cat=catalog??=loadCatalog(),lines=String(text).split(/\r?\n/).map(l=>l.trim());
  // Magic items carry the base inside one name line ("Smouldering Goat's Horn of Ease"): longest base name contained wins.
  // PoB text may drop diacritics ("Maelstrom Staff" vs base "Maelström Staff").
  const plain=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,''),magic=/^Rarity:\s*MAGIC/i.test(lines[0]),head=lines.slice(1,4).map(plain);
  const base=[...cat.bases.values()].filter(b=>head.some(l=>l===plain(b.name)||magic&&l.includes(plain(b.name)))).sort((a,b)=>b.name.length-a.name.length)[0];
  if(!base)return {status:'unknown',reason:'socket_base_unknown'};
  const item=emptyItem(base,100);
  item.implicits=(base.implicits??[]).map(id=>({id,kind:'implicit',fractured:false,values:cat.mods.get(id).stats.map(s=>s.min)}));
  return {status:'pass',max:maxSockets(cat,item,{ignoreLevel:true})};
 }catch{return {status:'unknown',reason:'socket_capacity_data_unavailable'};}
}
export function gemColours(){
 if(colours)return colours;
 const db=new DatabaseSync(path.join(dbRoot,'data/knowledge-3.30.sqlite'),{readOnly:true}),out=new Map(),sup=new Set();
 try{for(const row of db.prepare("SELECT id,name,payload_json FROM records WHERE category='gems'").all()){
  const g=JSON.parse(row.payload_json),colour=String(g.color??'').toUpperCase();
  if(!['R','G','B','W'].includes(colour))continue;
  for(const key of [row.id,row.name,g.display_name,g.display_name?.replace(/ Support$/,'')].filter(Boolean)){out.set(key,colour);if(g.is_support)sup.add(key);}
 }}finally{db.close();}
 supports=sup;return colours=out;
}
export function gemSupports(){gemColours();return supports;}
export function parsePhysicalSockets(text){
 const raw=/^Sockets:\s*(.*)$/im.exec(text??'')?.[1]?.trim();
 if(raw==null)return {status:'unknown',reason:'socket_layout_missing',links:[]};
 if(!raw)return {status:'pass',links:[]};
 if(!/^[RGBWAD](?:[- ][RGBWAD])*$/.test(raw))return {status:'fail',reason:'invalid_socket_layout',links:[]};
 return {status:'pass',links:raw.split(' ').map(l=>l.split('-'))};
}
// Support type rules per gem key (same keys as gemColours): active skill types, minion types, and for supports the
// allowed/excluded type expressions (PoB RPN with AND/OR/NOT), added types and secondary effects. Several records
// can share a name (e.g. Royale variants): all are kept and judged together, the more permissive reading wins.
let rules;
export function gemSupportRules(){
 if(rules)return rules;
 const db=new DatabaseSync(path.join(dbRoot,'data/knowledge-3.30.sqlite'),{readOnly:true}),out=new Map();
 try{for(const row of db.prepare("SELECT id,name,payload_json FROM records WHERE category='gems'").all()){
  const g=JSON.parse(row.payload_json),s=g.support_gem;
  const rule={name:g.display_name??row.name,support:!!g.is_support,types:g.active_skill?.types??null,minion_types:g.active_skill?.minion_types??null,
   allowed:s?.allowed_types??null,excluded:s?.excluded_types??null,added:[...(s?.added_types??[]),...(s?.added_minion_types??[])],secondary:g.secondary_granted_effect??null};
  for(const key of new Set([row.id,row.name,g.display_name,g.display_name?.replace(/ Support$/,'')].filter(Boolean))){if(!out.has(key))out.set(key,[]);out.get(key).push(rule);}
 }}finally{db.close();}
 return rules=out;
}
// PoB calcLib.doesTypeExpressionMatch: RPN over skill types; any true value left on the stack matches.
export function typeExpressionMatches(expr,types,minionTypes=null){
 const stack=[];
 for(const t of expr){
  if(t==='OR'){const o=stack.pop();stack[stack.length-1]=stack.at(-1)||o;}
  else if(t==='AND'){const o=stack.pop();stack[stack.length-1]=stack.at(-1)&&o;}
  else if(t==='NOT')stack[stack.length-1]=!stack.at(-1);
  else stack.push(types.has(t)||!!minionTypes?.has(t));
 }
 return stack.some(Boolean);
}
// Can support rule s apply to active rule a? Over-approximates "yes": with and without minion types and types added
// by other supports of the link, any reading that matches counts (unknown support rules are handled by the caller).
export function canSupport(s,a,added=[]){
 if(!a.types)return true;
 for(const extra of [[],added])for(const minion of [null,new Set(a.minion_types??[])]){
  const types=new Set([...a.types,...extra]);
  if(s.excluded?.length&&typeExpressionMatches(s.excluded,types,null))continue;
  if(!s.allowed?.length||typeExpressionMatches(s.allowed,types,minion))return true;
 }
 return false;
}
// Supports whose only effect on a gem they reach is a lower cost/reservation multiplier: PoB, which models the groups
// apart, then overstates that gem's cost (the conservative side). Enlighten handling elsewhere is unchanged.
const COST_ONLY_SUPPORTS=new Set(['Enlighten Support']);
// Since 3.29 socket colour does not restrict gems (any gem fits any socket; a matching R/G/B colour only adds +10%
// quality, not modelled here): only the number of sockets in a linked component matters (docs/BUILDING.md).
function fits(gems,sockets){return gems.length<=sockets.length;}
// Bounded matching: <=6 physical sockets per item. A support and its active
// gems must occupy the same linked component. A group without supports needs no links: its gems may sit in any
// socket. Separate declared groups first try separate components; if none exists they may share a link only when no
// support of one group can support an active gem of another (support type rules, PoB semantics) — then the PoB
// model of separate groups equals the real link — or the only such support is cost-only (Enlighten). Ambiguous
// arrangements remain unknown. A mismatch on an item whose sockets can still be relinked (not corrupted/mirrored)
// is unknown (crafting cost not modelled), not fail; a socket count above the item's sockets stays fail.
const locked=text=>/^\s*(Corrupted|Mirrored)\s*$/im.test(text)||/sockets cannot be modified/i.test(text);
const socketedMods=text=>String(text).split(/\r?\n/).filter(l=>!/^Sockets:/i.test(l)&&/socketed/i.test(l)).map(l=>l.replace(/^\{[^}]*\}/,'').trim());
// Interactions inside one shared component: [{support,gem,cost_only}] or null when a rule is missing.
function interactions(units,keyOf,ruleSet){
 const groupsIn=[...new Set(units.map(u=>u.group))];if(groupsIn.length<2)return [];
 const gemsOf=gi=>units.filter(u=>u.group===gi).flatMap(u=>u.gems),out=[];
 const rulesOf=x=>ruleSet.get(keyOf(x)??'')??null;
 const all=units.flatMap(u=>u.gems),added=all.flatMap(x=>(rulesOf(x)??[]).flatMap(r=>r.added));
 for(const gi of groupsIn)for(const s of gemsOf(gi)){
  const sr=rulesOf(s);if(!sr)return null;
  for(const r of sr){
   if(!r.support&&r.secondary)for(const gj of groupsIn)if(gj!==gi)out.push({support:s.name,gem:'group '+gj,cost_only:false,reason:'secondary_effect'});
   if(!r.support)continue;
   for(const gj of groupsIn){if(gj===gi)continue;for(const a of gemsOf(gj)){const ar=rulesOf(a);if(!ar)return null;
    for(const x of ar)if(!x.support&&canSupport(r,x,added))out.push({support:s.name,gem:a.name,cost_only:COST_ONLY_SUPPORTS.has(r.name)});}}
  }
 }
 return out;
}
// One slot item and its groups -> {assignments, notes} or {issue}.
function solveSlot(slot,groups,ctx){
 const {build}=ctx;
 // PoB uses Weapon 1/2 for the selected set; raw ItemSet also contains Swap.
 const physicalSlot=build.use_second_weapon_set&&/^Weapon [12]$/.test(slot)?slot+' Swap':slot;
 const text=build.slots.get(physicalSlot);
 if(!text)return {issue:{status:'fail',code:'socket_item_missing',slot}};
 if(/has no sockets/i.test(text))return {issue:{status:'fail',code:'item_forbids_sockets',slot}};
 const parsed=parsePhysicalSockets(text);
 if(parsed.status!=='pass')return {issue:{status:parsed.status,code:parsed.reason,slot}};
 const components=parsed.links.map(l=>l.filter(c=>!['A','D'].includes(c))).filter(l=>l.length);
 if(components.flat().length>6)return {issue:{status:'fail',code:'physical_socket_capacity',slot}};
 const capacity=ctx.capacityOf(text);
 if(capacity.status!=='pass')return {issue:{status:'unknown',code:capacity.reason,slot}};
 if(components.flat().length>capacity.max)return {issue:{status:/^Rarity:\s*(UNIQUE|RELIC)/im.test(text)?'unknown':'fail',code:'socket_class_capacity',slot}};
 const lookup=ctx.colours();if(!lookup)return {issue:{status:'unknown',code:'gem_colour_data_unavailable',slot}};
 const supportKeys=ctx.supports();
 const keyOf=x=>[x.gem_id,x.skill_id,x.name,x.name+' Support'].find(k=>k&&lookup.has(k));
 // Unknown support data -> every group is treated as linked (the stricter reading).
 const needs=groups.map(g=>{const keys=g.gems.map(keyOf);return {group:g.index,gems:g.gems,colours:keys.map(k=>k&&lookup.get(k)),free:!!supportKeys&&keys.every(k=>k&&!supportKeys.has(k))};});
 if(needs.some(n=>n.colours.some(c=>!c)))return {issue:{status:'unknown',code:'gem_colour_unknown',slot}};
 if(needs.reduce((n,g)=>n+g.colours.length,0)>components.flat().length)return {issue:{status:'fail',code:'physical_socket_capacity',slot}};
 const linked=needs.filter(n=>!n.free),free=needs.filter(n=>n.free).flatMap(n=>n.colours);
 const solve=comps=>{const choices=[];const match=(i,used)=>{if(i===linked.length)return fits(free,comps.filter((_,j)=>!used.has(j)).flat());for(let j=0;j<comps.length;j++)if(!used.has(j)&&fits(linked[i].colours,comps[j])){choices[i]=j;if(match(i+1,new Set([...used,j])))return true;}return false;};return match(0,new Set())?choices:null;};
 const choices=solve(components);
 if(choices)return {assignments:[...linked.map((n,i)=>({slot:physicalSlot,group:n.group,link:choices[i],colours:n.colours})),...needs.filter(n=>n.free).map(n=>({slot:physicalSlot,group:n.group,link:null,colours:n.colours}))]};
 // Shared links: linked groups as whole units, free gems one by one; every assignment that fits by count is judged
 // for cross-support; the first clean one proves the arrangement.
 const ruleSet=ctx.rules();
 const units=[...linked.map(n=>({group:n.group,gems:n.gems,size:n.gems.length})),...needs.filter(n=>n.free).flatMap(n=>n.gems.map(x=>({group:n.group,gems:[x],size:1})))];
 const room=components.map(c=>c.length),place=new Array(units.length);let best=null,clean=null,leaves=0;
 const judge=()=>{let bad=[],unknownRule=false;const cross=[];
  for(let j=0;j<components.length;j++){const inC=units.filter((_,i)=>place[i]===j);const r=ruleSet?interactions(inC,keyOf,ruleSet):null;
   if(r===null){if(new Set(inC.map(u=>u.group)).size>1)unknownRule=true;continue;}
   bad.push(...r.filter(x=>!x.cost_only));cross.push(...r.filter(x=>x.cost_only));}
  if(!unknownRule&&!bad.length)return {cross};best??={bad,unknownRule};return null;};
 const go=i=>{if(clean||leaves>50000)return;if(i===units.length){leaves++;const r=judge();if(r)clean={place:[...place],cross:r.cross};return;}
  for(let j=0;j<room.length;j++)if(room[j]>=units[i].size){room[j]-=units[i].size;place[i]=j;go(i+1);room[j]+=units[i].size;if(clean)return;}};
 go(0);
 if(clean){
  const byGroup=new Map();units.forEach((u,i)=>{if(!byGroup.has(u.group))byGroup.set(u.group,new Set());byGroup.get(u.group).add(clean.place[i]);});
  const shared=new Set(clean.place.filter((j,i)=>clean.place.some((k,m)=>k===j&&units[m].group!==units[i].group)));
  return {assignments:needs.map(n=>{const links=[...byGroup.get(n.group)];return {slot:physicalSlot,group:n.group,link:n.free&&links.length!==1?null:links[0],colours:n.colours,...(links.some(j=>shared.has(j))?{shared_link:true}:{})};}),
   notes:clean.cross.length?[{slot,code:'cost_only_cross_support',pairs:[...new Map(clean.cross.map(({support,gem})=>[support+'|'+gem,{support,gem}])).values()]}]:[]};
 }
 if(best){
  if(best.unknownRule)return {issue:{status:'unknown',code:'support_type_data_unavailable',slot}};
  return {issue:{status:'unknown',code:'shared_link_cross_support',slot,pairs:[...new Map(best.bad.map(({support,gem,reason})=>[support+'|'+gem,{support,gem,...(reason?{reason}:{})}])).values()].slice(0,6)}};
 }
 // Colour never blocks a fit since 3.29, so recolouring cannot help: only links do (audit #4).
 if(locked(text))return {issue:{status:groups.length===1?'fail':'unknown',code:groups.length===1?'links_mismatch':'group_link_partition_unverified',slot}};
 return {issue:{status:'unknown',code:linked.length>1?'group_link_partition_unverified':'socket_relink_required',slot}};
}
const GEAR_SLOTS=['Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots','Amulet','Ring 1','Ring 2','Ring 3','Belt'];
const SOCKET_GEAR=['Weapon 1','Weapon 2','Helmet','Body Armour','Gloves','Boots'];
export function physicalSocketCheck(build,{colours:provided=null,supports:providedSupports=null,rules:providedRules=null,capacityOf=socketCapacity}={}){
 const issues=[],assignments=[],notes=[],placements=[],bySlot=new Map(),unassigned=[];
 // Injected colour data without injected support/rule data means those are unknown (stricter readings).
 const once=f=>{let done=false,v;return ()=>{if(!done){done=true;try{v=f();}catch{v=null;}}return v;};};
 const ctx={build,capacityOf,colours:once(()=>provided??gemColours()),supports:once(()=>providedSupports??(provided?null:gemSupports())),rules:once(()=>providedRules??(provided?null:gemSupportRules()))};
 for(const group of build.groups.filter(g=>g.enabled)){
  if(group.source){if(group.slot&&!build.slots.has(group.slot))issues.push({status:'fail',code:'granted_skill_item_missing',group:group.index,slot:group.slot});continue;}
  if(!group.gems.length)continue;
  if(!group.slot){unassigned.push(group);continue;}
  if(!bySlot.has(group.slot))bySlot.set(group.slot,[]);bySlot.get(group.slot).push(group);
 }
 const results=new Map();
 for(const [slot,groups] of bySlot)results.set(slot,solveSlot(slot,groups,ctx));
 // A group without a slot is placed into a slot item of the active set whose sockets and links fit it beside the
 // groups already there. Items with "Socketed" modifiers are skipped (PoB did not apply them to this group).
 // Slots holding disabled groups come last (their gems may physically sit there).
 const disabledIn=new Set(build.groups.filter(g=>!g.enabled&&g.slot).map(g=>g.slot));
 for(const group of unassigned){
  if(!ctx.rules()){issues.push({status:'unknown',code:'unassigned_skill_group',group:group.index,reason:'support_type_data_unavailable'});continue;}
  const tried=[];let placed=null;
  const order=GEAR_SLOTS.filter(s=>!results.get(s)?.issue).sort((a,b)=>(disabledIn.has(a)-disabledIn.has(b))||((bySlot.get(a)?.length??0)-(bySlot.get(b)?.length??0)));
  for(const slot of order){
   const physicalSlot=build.use_second_weapon_set&&/^Weapon [12]$/.test(slot)?slot+' Swap':slot,text=build.slots.get(physicalSlot);
   if(!text||!/^Sockets:/im.test(text)){tried.push({slot,reason:text?'no_sockets':'no_item'});continue;}
   const mods=socketedMods(text);if(mods.length){tried.push({slot,reason:'socketed_modifiers',detail:mods.slice(0,3)});continue;}
   const r=solveSlot(slot,[...(bySlot.get(slot)??[]),group],ctx);
   if(r.issue){tried.push({slot,reason:r.issue.code,status:r.issue.status});continue;}
   placed={slot,r};break;
  }
  if(placed){
   if(!bySlot.has(placed.slot))bySlot.set(placed.slot,[]);bySlot.get(placed.slot).push(group);results.set(placed.slot,placed.r);
   placements.push({group:group.index,slot:placed.slot,basis:'free_sockets_fit_links_and_no_socketed_modifiers',skipped:tried});
   continue;
  }
  // Fail only when every socketed gear slot holds an item and none has room by socket count; otherwise unknown.
  const allGear=SOCKET_GEAR.every(s=>build.slots.get(build.use_second_weapon_set&&/^Weapon [12]$/.test(s)?s+' Swap':s));
  const countOnly=SOCKET_GEAR.every(s=>tried.some(t=>t.slot===s&&['physical_socket_capacity','no_sockets'].includes(t.reason)));
  issues.push({status:allGear&&countOnly?'fail':'unknown',code:allGear&&countOnly?'unassigned_skill_group_no_room':'unassigned_skill_group',group:group.index,tried});
 }
 for(const r of results.values()){if(r.issue)issues.push(r.issue);else{assignments.push(...r.assignments.map(a=>placements.some(p=>p.group===a.group)?{...a,inferred_slot:true}:a));notes.push(...(r.notes??[]));}}
 return {status:issues.some(i=>i.status==='fail')?'fail':issues.length?'unknown':'pass',issues,assignments,placements,notes,basis:'physical Item sockets and pinned gem colour data; whole groups require linked sockets; shared links only without cross-support (support type rules)'};
}
