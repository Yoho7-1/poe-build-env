import {catalog,itemPool,buildItem} from './item-builder.mjs';
import {influenceSuffix} from '../experiments/craft-lab/v2/catalog.mjs';
import {generateUniqueCandidates,uniquesCatalog} from './analysis-candidates.mjs';
import {targetDamage} from './design-objectives.mjs';

const types={ignite_dps:'Fire',bleed_dps:'Physical',poison_dps:'Chaos'};
export function quiverProposals(baseName,metric,itemLevel=84,resistance='FireResistance'){
  if(!Object.hasOwn(types,metric))return [];
  const cat=catalog(),base=[...cat.bases.values()].find(b=>b.name===baseName&&b.item_class==='Quiver');
  if(!base)return [];
  const plans=[];
  const wanted=['GlobalDamageOverTimeMultiplierWithAttacks',types[metric]+'DamageOverTimeMultiplierWithAttacks'];
  for(const influence of Object.keys(influenceSuffix)){
    const input={base:base.id,item_level:itemLevel,influences:[influence],rarity:'rare'};
    const pool=itemPool({...input,tiers:20,limit:500},cat).types;
    const ids=[],groups=new Set(),used={prefix:0,suffix:0};
    for(const type of [...wanted,'IncreasedLife','DamageWithBowSkills',resistance,'PhysicalDamage','ColdDamage']){
      const mod=pool.find(m=>m.type===type&&used[m.side]<3&&!m.groups.some(g=>groups.has(g)));
      const tier=mod?.tiers.find(t=>t.ilvl<=itemLevel&&t.weight>0);
      if(!tier)continue;
      used[mod.side]++;mod.groups.forEach(g=>groups.add(g));
      ids.push({id:tier.id,type});
    }
    if(!wanted.every(type=>ids.some(x=>x.type===type)))continue;
    const item=buildItem({...input,mods:ids.map(x=>x.id),roll:'mid'},cat);
    if(item.legal&&!item.hypothetical)plans.push({influence,mods:ids,text:item.text,base:base.name,
      item_level:itemLevel,pool_check:item.acquisition,craft:'unknown',price:null});
  }
  return plans;
}

export function amplifiers(file,request){
  const names=uniquesCatalog().filter(x=>x.item_class==='Bow'&&x.availability?.status==='source_asserted_obtainable'
    &&/bonuses gained from.*quiver/i.test(x.effects?.explicit_fixed??'')).map(x=>x.name);
  return [...new Set(names)].flatMap(name=>generateUniqueCandidates({file,slot:'Weapon 1',search:name,mainGem:request.skill})
    .candidates.filter(c=>c.generated.name===name)).slice(0,2);
}

// Opt-in on scratch kits. The socket plan is generated later against the actual
// selected bases. Do not copy a socket layout from the previous weapon.
export function pairPlans(file,changes,request){
  const metric=targetDamage(request);
  if(!request.equipment_pairs||request.constraints?.uniques==='none'||request.budget?.amount!=null||
     !Object.hasOwn(types,metric))return [];
  const items=changes.replace_items??[];
  const base=items.find(i=>i.slot==='Weapon 2')?.text?.split(/\r?\n/)[2];
  if(!base||!items.some(i=>i.slot==='Weapon 1'))return [];
  const choices=['Fire','Cold','Lightning'].flatMap(k=>quiverProposals(base,metric,84,k+'Resistance'));
  if(!choices.length)return [];
  const swap=(w,q)=>({...changes,replace_items:items.map(i=>i.slot==='Weapon 1'&&w?w.changes.replace_items[0]:
    i.slot==='Weapon 2'&&q?{slot:i.slot,text:q.text}:i)});
  const propose=(w,q)=>({kind:'equipment_pair',weapon:w?.generated?.name??null,
    offhand:q?{base:q.base,influence:q.influence,item_level:q.item_level,mods:q.mods}:null,
    price:null,acquisition:'unknown',changes:swap(w,q)});
  const weapons=amplifiers(file,request);
  return [...choices.map(q=>propose(null,q)),...weapons.flatMap(w=>[propose(w,null),...choices.map(q=>propose(w,q))])];
}
