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
function fits(gems,sockets){
 if(gems.length>sockets.length)return false;
 const available=[...sockets];
 for(const colour of gems.filter(c=>c!=='W')){let i=available.indexOf(colour);if(i<0)i=available.indexOf('W');if(i<0)return false;available.splice(i,1);}
 return gems.filter(c=>c==='W').length<=available.length;
}
// Bounded matching: <=6 physical sockets per item. A support and its active
// gems must occupy the same linked component; separate declared groups use
// separate components. A group without supports needs no links: its gems may
// sit in any socket of the components no linked group uses. Ambiguous/unsupported
// arrangements remain unknown. A mismatch on an item whose sockets can still be
// recoloured/relinked (not corrupted/mirrored) is unknown (crafting cost not
// modelled), not fail; a socket count above the item's sockets stays fail.
const locked=text=>/^\s*(Corrupted|Mirrored)\s*$/im.test(text)||/sockets cannot be modified/i.test(text);
export function physicalSocketCheck(build,{colours:provided=null,supports:providedSupports=null,capacityOf=socketCapacity}={}){
 const issues=[],assignments=[],bySlot=new Map();let lookup=provided,supportKeys=providedSupports??(provided?null:undefined);
 for(const group of build.groups.filter(g=>g.enabled)){
  if(group.source){if(group.slot&&!build.slots.has(group.slot))issues.push({status:'fail',code:'granted_skill_item_missing',group:group.index,slot:group.slot});continue;}
  if(!group.gems.length)continue;
  if(!group.slot){issues.push({status:'unknown',code:'unassigned_skill_group',group:group.index});continue;}
  if(!bySlot.has(group.slot))bySlot.set(group.slot,[]);bySlot.get(group.slot).push(group);
 }
 for(const [slot,groups] of bySlot){
  // PoB uses Weapon 1/2 for the selected set; raw ItemSet also contains Swap.
  const physicalSlot=build.use_second_weapon_set&&/^Weapon [12]$/.test(slot)?slot+' Swap':slot;
  const text=build.slots.get(physicalSlot);
  if(!text){issues.push({status:'fail',code:'socket_item_missing',slot});continue;}
  if(/has no sockets/i.test(text)){issues.push({status:'fail',code:'item_forbids_sockets',slot});continue;}
  const parsed=parsePhysicalSockets(text);
  if(parsed.status!=='pass'){issues.push({status:parsed.status,code:parsed.reason,slot});continue;}
  const components=parsed.links.map(l=>l.filter(c=>!['A','D'].includes(c))).filter(l=>l.length);
  if(components.flat().length>6){issues.push({status:'fail',code:'physical_socket_capacity',slot});continue;}
  const capacity=capacityOf(text);
  if(capacity.status!=='pass'){issues.push({status:'unknown',code:capacity.reason,slot});continue;}
  if(components.flat().length>capacity.max){issues.push({status:/^Rarity:\s*(UNIQUE|RELIC)/im.test(text)?'unknown':'fail',code:'socket_class_capacity',slot});continue;}
  if(!lookup)try{lookup=gemColours();}catch{issues.push({status:'unknown',code:'gem_colour_data_unavailable',slot});continue;}
  if(supportKeys===undefined)try{supportKeys=gemSupports();}catch{supportKeys=null;}
  const keyOf=x=>[x.gem_id,x.skill_id,x.name,x.name+' Support'].find(k=>k&&lookup.has(k));
  // Unknown support data -> every group is treated as linked (the stricter reading).
  const needs=groups.map(g=>{const keys=g.gems.map(keyOf);return {group:g.index,colours:keys.map(k=>k&&lookup.get(k)),free:!!supportKeys&&keys.every(k=>k&&!supportKeys.has(k))};});
  if(needs.some(n=>n.colours.some(c=>!c))){issues.push({status:'unknown',code:'gem_colour_unknown',slot});continue;}
  if(needs.reduce((n,g)=>n+g.colours.length,0)>components.flat().length){issues.push({status:'fail',code:'physical_socket_capacity',slot});continue;}
  const linked=needs.filter(n=>!n.free),free=needs.filter(n=>n.free).flatMap(n=>n.colours);
  const solve=comps=>{const choices=[];const match=(i,used)=>{if(i===linked.length)return fits(free,comps.filter((_,j)=>!used.has(j)).flat());for(let j=0;j<comps.length;j++)if(!used.has(j)&&fits(linked[i].colours,comps[j])){choices[i]=j;if(match(i+1,new Set([...used,j])))return true;}return false;};return match(0,new Set())?choices:null;};
  const choices=solve(components);
  if(!choices){
   const white=solve(components.map(c=>c.map(()=>'W')));
   // Multiple PoB groups can model toggled/conditional skills in one real link.
   // Do not certify this without a dependency/activation model.
   if(locked(text))issues.push({status:groups.length===1||white?'fail':'unknown',code:groups.length===1||white?'links_or_colours_mismatch':'group_link_partition_unverified',slot});
   else issues.push({status:'unknown',code:white?'socket_recolour_required':linked.length>1?'group_link_partition_unverified':'socket_relink_required',slot});
  }else assignments.push(...linked.map((n,i)=>({slot:physicalSlot,group:n.group,link:choices[i],colours:n.colours})),...needs.filter(n=>n.free).map(n=>({slot:physicalSlot,group:n.group,link:null,colours:n.colours})));
 }
 return {status:issues.some(i=>i.status==='fail')?'fail':issues.length?'unknown':'pass',issues,assignments,basis:'physical Item sockets and pinned gem colour data; whole groups require linked sockets'};
}
