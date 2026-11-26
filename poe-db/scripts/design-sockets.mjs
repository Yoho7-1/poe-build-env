import {socketCapacity} from './physical-sockets.mjs';
// Pack only plain aura groups. Trigger, curse, main and other support arrangements are preserved.
export function packAuraGroups(groups,gems){
 const byName=new Map([...gems.values()].map(g=>[g.name,g]));
 const eligible=g=>!g.main&&g.enabled!==false&&g.gems?.length&&g.gems.every(x=>x.enabled!==false&&(x.name==='Enlighten'||(!byName.get(x.name)?.is_support&&byName.get(x.name)?.types?.includes('Aura'))));
 const aura=groups.filter(eligible);
 if(!aura.some(g=>g.gems.some(x=>x.name==='Enlighten')))return groups;
 const support=aura.flatMap(g=>g.gems).filter(x=>x.name==='Enlighten').sort((a,b)=>(b.level??1)-(a.level??1)||(b.quality??0)-(a.quality??0))[0];
 const skills=aura.flatMap(g=>g.gems).filter(x=>x.name!=='Enlighten');
 const packed=[];
 for(let i=0;i<skills.length;i+=3)packed.push({...aura[packed.length],gems:[...skills.slice(i,i+3),{...support}]});
 const result=[];let inserted=false;
 for(const group of groups){if(eligible(group)){if(!inserted){result.push(...packed);inserted=true;}}else result.push(group);}
 return result;
}
// The class table is a planning cap for generated (scratch) items only. Author (seed) items carry real
// "Sockets:" lines, judged by physical-sockets.mjs (physicalSocketCheck): pass {physical:true} there.
// items: optional Map slot -> item text; the socket cap then comes from that item's base (craft-lab maxSockets: one-hand,
// shield, quiver 3; two-hand and bow 6), the slot table is the fallback for a slot without a known base (audit #5).
export function socketGroupIssues(groups,{physical=false,items=null}={}){
 const counts=new Map(),issues=[];
 const table={'Body Armour':6,Helmet:4,Gloves:4,Boots:4,'Weapon 1':6,'Weapon 2':3,'Ring 1':1,'Ring 2':1};
 const capOf=slot=>{const text=items?.get(slot);const c=text?socketCapacity(text):null;return c?.status==='pass'?c.max:table[slot];};
 for(const g of groups){if(g.enabled===false)continue;if(!g.slot){if(g.main)issues.push({code:'unassigned_main_sockets',detail:'Main skill group has no physical item slot'});continue;}const n=(g.gems??[]).length;counts.set(g.slot,(counts.get(g.slot)??0)+n);if((g.gems??[]).filter(x=>x.name==='Enlighten').length>1)issues.push({code:'duplicate_enlighten',detail:`${g.label??g.slot}: multiple Enlighten gems in one linked group`});}
 if(!physical)for(const [slot,n] of counts){const cap=capOf(slot);if(cap!=null&&n>cap)issues.push({code:'socket_capacity',detail:`${slot}: ${n} gems exceed ${cap} sockets`});}
 return issues;
}
export function physicalSocketPlans(groups,gems){
 const byName=new Map([...gems.values()].map(g=>[g.name,g])),slots=new Map();
 for(const group of groups){if(group.enabled===false||!group.slot)continue;// Generated items get white sockets: since 3.29 colour does not restrict gems, but a matching R/G/B socket gives +10%
  // quality in PoB, and colouring every socket to its gem would be free quality the kit price does not pay (audit #2).
  const colours=(group.gems??[]).map(()=>'W');if(!slots.has(group.slot))slots.set(group.slot,[]);slots.get(group.slot).push(colours.join('-'));}
 return [...slots].map(([slot,links])=>({slot,sockets:links.join(' ')}));
}
export function socketedItemText(text,sockets){
 if(/^Sockets:/m.test(text))return text.replace(/^Sockets:.*$/m,`Sockets: ${sockets}`);
 if(/^Implicits:/m.test(text))return text.replace(/^Implicits:/m,`Sockets: ${sockets}\nImplicits:`);
 const lines=text.split('\n');lines.splice(3,0,`Sockets: ${sockets}`);return lines.join('\n');
}

// Seed groups that hold more gems than the slot item has sockets: PoB marks gems added by hand (not imported from the
// game) as level 1 / quality 0 appended at the end (S1 F10 audit), so those trailing gems are dropped until the slot's
// groups fit. Groups whose excess is not such a gem are left as they are (the physical check fails them honestly),
// unless dropGroups: then whole author groups of the slot are dropped, last first, until it fits (the author's
// arrangement cannot exist physically; reported as dropped_groups). A group with main:true is counted, never cut.
// groups: [{slot, main?, gems:[{name,level,quality}]}]; socketsOf(slot) -> socket count or null (unknown: untouched).
export function trimHandAddedGems(groups,socketsOf,{dropGroups=false}={}){
 const out=groups.map(g=>({...g,gems:[...g.gems]})),dropped=[],droppedGroups=new Set();
 for(const slot of new Set(out.map(g=>g.slot).filter(Boolean))){
  const cap=socketsOf(slot);if(!Number.isFinite(cap))continue;
  const inSlot=out.filter(g=>g.slot===slot),cut=[...inSlot].reverse().filter(g=>!g.main);
  let excess=inSlot.reduce((n,g)=>n+g.gems.length,0)-cap;
  for(const g of cut)while(excess>0&&g.gems.length>1&&(g.gems.at(-1).level??1)<=1&&!(g.gems.at(-1).quality>0)){dropped.push({slot,gem:g.gems.pop().name});excess--;}
  if(dropGroups)for(const g of cut)if(excess>0){droppedGroups.add(g);excess-=g.gems.length;}
 }
 return {groups:out.filter(g=>!droppedGroups.has(g)),dropped,dropped_groups:[...droppedGroups].map(g=>({slot:g.slot,label:g.label??null,gems:g.gems.map(x=>x.name)}))};
}
