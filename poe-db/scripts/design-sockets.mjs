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
export function socketGroupIssues(groups,{physical=false}={}){
 const counts=new Map(),issues=[];
 const caps={'Body Armour':6,Helmet:4,Gloves:4,Boots:4,'Weapon 1':6,'Weapon 2':6,'Ring 1':1,'Ring 2':1};
 for(const g of groups){if(g.enabled===false)continue;if(!g.slot){if(g.main)issues.push({code:'unassigned_main_sockets',detail:'Main skill group has no physical item slot'});continue;}const n=(g.gems??[]).length;counts.set(g.slot,(counts.get(g.slot)??0)+n);if((g.gems??[]).filter(x=>x.name==='Enlighten').length>1)issues.push({code:'duplicate_enlighten',detail:`${g.label??g.slot}: multiple Enlighten gems in one linked group`});}
 if(!physical)for(const [slot,n] of counts)if(caps[slot]!=null&&n>caps[slot])issues.push({code:'socket_capacity',detail:`${slot}: ${n} gems exceed ${caps[slot]} sockets`});
 return issues;
}
export function physicalSocketPlans(groups,gems){
 const byName=new Map([...gems.values()].map(g=>[g.name,g])),slots=new Map();
 for(const group of groups){if(group.enabled===false||!group.slot)continue;const colours=(group.gems??[]).map(g=>(byName.get(g.name)?.colour??'w').toUpperCase());if(!slots.has(group.slot))slots.set(group.slot,[]);slots.get(group.slot).push(colours.join('-'));}
 return [...slots].map(([slot,links])=>({slot,sockets:links.join(' ')}));
}
export function socketedItemText(text,sockets){
 if(/^Sockets:/m.test(text))return text.replace(/^Sockets:.*$/m,`Sockets: ${sockets}`);
 if(/^Implicits:/m.test(text))return text.replace(/^Implicits:/m,`Sockets: ${sockets}\nImplicits:`);
 const lines=text.split('\n');lines.splice(3,0,`Sockets: ${sockets}`);return lines.join('\n');
}
