import {createHash} from 'node:crypto';

export const IDENTITY_SCHEMA='poe-delivered-component/2';
export const array=x=>x==null?[]:Array.isArray(x)?x:[x];
export const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
export const identityHash=value=>createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
export const normalizedLines=text=>String(text??'').replace(/\r/g,'').split('\n').map(l=>l.trim().replace(/[\t ]+/g,' ')).filter(Boolean);
const numeric=v=>Number.isFinite(Number(v))?Number(v):String(v);

// Preserve every engine input, including XML children outside the raw text. No
// absolute path, XML item id or indentation is part of a delivered variant.
// Raw order remains significant: Implicits and legacy ModRange use line indices.
export function deliveredItem(record){
 const raw=typeof record==='string'?{text:record}:record??{};
 const selectors=Object.fromEntries(['variant','variantAlt','variantAlt2','variantAlt3','variantAlt4','variantAlt5'].filter(k=>raw[k]!=null).map(k=>[k,numeric(raw[k])]));
 const ranges=array(raw.ModRange).map(r=>({id:numeric(r.id),range:numeric(r.range??1)})).sort((a,b)=>a.id-b.id||String(a.range).localeCompare(String(b.range)));
 const extra=Object.fromEntries(Object.entries(raw).filter(([k])=>!['id','text','ModRange',...Object.keys(selectors)].includes(k)));
 const semantic={lines:normalizedLines(raw.text),selectors,ranges,extra:stable(extra)};
 const issues=[];
 if(new Set(ranges.map(r=>r.id)).size!==ranges.length)issues.push('duplicate_mod_range_id');
 if(ranges.some(r=>!Number.isInteger(r.id)||r.id<1||typeof r.range!=='number'||r.range<0||r.range>1))issues.push('invalid_mod_range');
 return {identity_schema:IDENTITY_SCHEMA,variant:identityHash({schema:IDENTITY_SCHEMA,kind:'item',...semantic}),semantic,text:semantic.lines.join('\n'),issues};
}
export function deliveredGem(gem){
 const semantic={name:gem.name??null,skill_id:gem.skill_id??null,gem_id:gem.gem_id??null,level:gem.level??null,quality:gem.quality??null};
 return {identity_schema:IDENTITY_SCHEMA,variant:identityHash({schema:IDENTITY_SCHEMA,kind:'gem',...semantic}),semantic};
}
export function requiredJewels(build){
 const jewels=new Map(),omitted=[];
 for(const [node,text] of build.jewels){
  if(!text)continue;
  if(node<65536&&build.allocated&&!build.allocated.has(String(node))){omitted.push({slot:'jewel:'+node,reason:'unallocated_tree_socket'});continue;}
  jewels.set(node,text);
 }
 return {jewels,omitted};
}

// Item sets store both weapon sets. A swap is payable only when a scenario
// explicitly requires it; identical XML object ids are one physical purchase.
export function requiredEquipment(build,{requiredWeaponSets=[]}={}){
 const sets=new Set([build.use_second_weapon_set?2:1,...requiredWeaponSets]);
 if([...sets].some(x=>![1,2].includes(x)))throw Error('requiredWeaponSets must contain 1 or 2');
 const required=[],omitted=[],physical=new Map();
 for(const [slot,text] of build.slots){
  const weapon=/^Weapon [12](?: Swap)?(?: Abyssal Socket \d+)?$/.test(slot),set=/ Swap(?: |$)/.test(slot)?2:1;
  const row={slot,text,item_id:build.slot_item_ids?.get(slot)??null};
  if(weapon&&!sets.has(set)){omitted.push({...row,reason:'inactive_weapon_set'});continue;}
  required.push({...row,phase:weapon?set:'common'});
 }
 for(const row of required){
  const key=row.item_id??'slot:'+row.slot;
  if(!physical.has(key))physical.set(key,[]);
  const copies=physical.get(key);
  // The same XML Item id in both Ring slots requires two simultaneous copies.
  // A copy shared across mutually exclusive weapon sets is purchased once.
  let copy=row.phase==='common'?null:copies.find(c=>!c.phases.includes('common')&&!c.phases.includes(row.phase));
  if(!copy){copy={...row,slots:[],phases:[]};copies.push(copy);}
  copy.slots.push(row.slot);copy.phases.push(row.phase);
 }
 return {items:[...physical.values()].flat(),omitted,required_weapon_sets:[...sets].sort()};
}
