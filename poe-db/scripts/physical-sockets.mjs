import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {dbRoot} from './workspace.mjs';
import {loadCatalog} from '../experiments/craft-lab/v2/catalog.mjs';
import {emptyItem} from '../experiments/craft-lab/v2/item.mjs';
import {maxSockets} from '../experiments/craft-lab/v2/sockets.mjs';
let colours;
let catalog;
export function socketCapacity(text){
 try{
  const cat=catalog??=loadCatalog(),lines=String(text).split(/\r?\n/).map(l=>l.trim());
  const base=[...cat.bases.values()].find(b=>lines.slice(1,4).includes(b.name));
  if(!base)return {status:'unknown',reason:'socket_base_unknown'};
  const item=emptyItem(base,100);
  item.implicits=(base.implicits??[]).map(id=>({id,kind:'implicit',fractured:false,values:cat.mods.get(id).stats.map(s=>s.min)}));
  return {status:'pass',max:maxSockets(cat,item,{ignoreLevel:true})};
 }catch{return {status:'unknown',reason:'socket_capacity_data_unavailable'};}
}
export function gemColours(){
 if(colours)return colours;
 const db=new DatabaseSync(path.join(dbRoot,'data/knowledge-3.30.sqlite'),{readOnly:true}),out=new Map();
 try{for(const row of db.prepare("SELECT id,name,payload_json FROM records WHERE category='gems'").all()){
  const g=JSON.parse(row.payload_json),colour=String(g.color??'').toUpperCase();
  if(!['R','G','B','W'].includes(colour))continue;
  for(const key of [row.id,row.name,g.display_name,g.display_name?.replace(/ Support$/,'')].filter(Boolean))out.set(key,colour);
 }}finally{db.close();}
 return colours=out;
}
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
// separate components. Ambiguous/unsupported arrangements remain unknown.
export function physicalSocketCheck(build,{colours:provided=null,capacityOf=socketCapacity}={}){
 const issues=[],assignments=[],bySlot=new Map();let lookup=provided;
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
  const needs=groups.map(g=>({group:g.index,colours:g.gems.map(x=>lookup.get(x.gem_id)??lookup.get(x.skill_id)??lookup.get(x.name)??lookup.get(x.name+' Support'))}));
  if(needs.some(n=>n.colours.some(c=>!c))){issues.push({status:'unknown',code:'gem_colour_unknown',slot});continue;}
  if(needs.reduce((n,g)=>n+g.colours.length,0)>components.flat().length){issues.push({status:'fail',code:'physical_socket_capacity',slot});continue;}
  const choices=[];
  const match=(i,used)=>{if(i===needs.length)return true;for(let j=0;j<components.length;j++)if(!used.has(j)&&fits(needs[i].colours,components[j])){choices[i]=j;if(match(i+1,new Set([...used,j])))return true;}return false;};
  if(!match(0,new Set())){
   // Multiple PoB groups can model toggled/conditional skills in one real link.
   // Do not certify this without a dependency/activation model.
   issues.push({status:groups.length===1?'fail':'unknown',code:groups.length===1?'links_or_colours_mismatch':'group_link_partition_unverified',slot});
  }else assignments.push(...needs.map((n,i)=>({slot:physicalSlot,group:n.group,link:choices[i],colours:n.colours})));
 }
 return {status:issues.some(i=>i.status==='fail')?'fail':issues.length?'unknown':'pass',issues,assignments,basis:'physical Item sockets and pinned gem colour data; whole groups require linked sockets'};
}
