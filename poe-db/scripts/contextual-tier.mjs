// Removal evidence only: this is not a prediction of the gain from adding an item.
import { componentKeys } from './corpus-learn.mjs';
export const TIER_LABELS = ['core','major','minor','negligible','removal_improves'];
const weights = [4,3,2,0,-1];
export function modelContext(card) {
  const f = card?.features ?? card ?? {};
  return Object.fromEntries(['ascendancy','main_skill','damage_scope','primary_form','primary_type','defense_pool'].map(k=>[k,typeof f[k]==='string'&&f[k]?f[k]:null]));
}
export function contextualKeys(c) {
  const ctx=modelContext(c.context), base=componentKeys(c);
  // Only features available before calculating an ablation are allowed here.
  return [...base, ...['primary_form','primary_type','defense_pool','ascendancy','main_skill'].flatMap(field=>ctx[field]?base.map(k=>`${k}|${field}=${ctx[field]}`):[])];
}
export function trainContextualTier(rows,{strength=12}={}) {
  const keys={}, balance=new Map();
  for(const r of rows) {const id=JSON.stringify([r.family??r.build,r.kind]);balance.set(id,(balance.get(id)??0)+1);}
  const builds=new Set();
  for(const r of rows){if(!TIER_LABELS.includes(r.tier))continue;builds.add(r.build);const w=1/balance.get(JSON.stringify([r.family??r.build,r.kind]));
    for(const k of contextualKeys(r)){const s=keys[k]??={n:0,mass:0,counts:Array(5).fill(0),families:new Set()};s.n++;s.mass+=w;s.counts[TIER_LABELS.indexOf(r.tier)]+=w;s.families.add(r.family??r.build);}
  }
  for(const s of Object.values(keys)){s.builds=s.families.size;delete s.families;}
  return {kind:'contextual_tier_v1',schema:1,task:'removal',strength,rows:rows.length,builds:builds.size,keys,weighting:'one unit per family and component kind'};
}
export function predictContextualTier(model,c){
  const base=componentKeys(c),ctx=modelContext(c.context);
  let probabilities=Array(5).fill(.2),key=null,n=0,seen=new Set();
  const update=k=>{if(seen.has(k))return;seen.add(k);const s=model.keys[k];if(!s||s.builds<2)return;
    // Effective family support, rather than correlated component count.
    const alpha=s.builds/(s.builds+model.strength);
    probabilities=probabilities.map((p,i)=>(1-alpha)*p+alpha*s.counts[i]/s.mass);key=k;n=s.n;
  };
  for(const k of [...base].reverse())update(k);
  for(const field of ['primary_form','primary_type','defense_pool','ascendancy','main_skill'])if(ctx[field])for(const k of [...base].reverse())update(`${k}|${field}=${ctx[field]}`);
  const index=probabilities.indexOf(Math.max(...probabilities));
  return {tier:TIER_LABELS[index],key,n,probabilities:Object.fromEntries(TIER_LABELS.map((t,i)=>[t,probabilities[i]])),expected_weight:probabilities.reduce((s,p,i)=>s+p*weights[i],0),confidence:probabilities[index],entropy:-probabilities.reduce((s,p)=>s+(p?p*Math.log(p):0),0)/Math.log(5),task:'removal',ood:key===null,matched_context:key?.includes('|')??false,context_fields:Object.keys(ctx).filter(k=>ctx[k]!==null)};
}
