// PoB 2.68.1, Modules/Data.lua and CalcOffence.lua. One selected skill,
// except FullDPS (enabled groups). No fallback to CombinedDPS or per-stack poison.
export const DOT_CAP = 35791394;
export const DOT_KEYS = ['ignite_dps','bleed_dps','poison_dps','total_dot_dps'];
const fields = {
  hit_dps:'TotalDPS', ignite_dps:'IgniteDPS', bleed_dps:'BleedDPS',
  poison_dps:'TotalPoisonDPS', total_dot_dps:'TotalDotDPS', full_dps:'FullDPS',
  ignite_chance:'IgniteChance', poison_chance:'PoisonChance', bleed_chance:'BleedChance',
  ignite_duration:'IgniteDuration', hit_chance:'HitChance', crit_chance:'CritChance',
  energy_shield:'EnergyShield', maximum_mana:'Mana', mana_unreserved:'ManaUnreserved',
  life_regen:'LifeRegenRecovery', mana_regen:'ManaRegenRecovery',
  spell_suppression:'SpellSuppressionChance', block:'BlockChance', spell_block:'SpellBlockChance',
  ...Object.fromEntries(['Physical','Fire','Cold','Lightning','Chaos'].map(t=>[t.toLowerCase()+'_max_hit',t+'MaximumHitTaken']))
};
export const componentKeys = Object.keys(fields);
const presets = {pinnacle:'Pinnacle',uber:'Uber',normal:'None',map_boss:'Boss'};
export function targetConfig(request) {
  const name=request.target_scenario;
  if(name==null)return {};
  if(typeof name!=='string'||!Object.hasOwn(presets,name))throw Error('Unsupported target_scenario: '+name);
  return {enemyIsBoss:presets[name],presetBossSkills:'None'};
}
export function normalizeTargets(request) {
  targetConfig(request);
  for(const [key,value] of Object.entries(request.minimum_requirements??{})){
    if(value==='dot_cap'&&DOT_KEYS.includes(key))request.minimum_requirements[key]=DOT_CAP;
    if(DOT_KEYS.includes(key)&&request.minimum_requirements[key]>DOT_CAP)throw Error(key+' exceeds PoB DoT cap');
  }
}
export function components(output={}) {
  return Object.fromEntries(Object.entries(fields).map(([key,field])=>{
    const v=output?.[field];
    return [key,!Number.isFinite(v)?null:DOT_KEYS.includes(key)?Math.min(DOT_CAP,v):v];
  }));
}
export function targetMatches(request,config) {
  return Object.entries(targetConfig(request)).every(([k,v])=>config?.[k]===v);
}
export function targetDamage(request){
  return [...DOT_KEYS,'hit_dps','full_dps'].find(k=>request.minimum_requirements?.[k]>0)??null;
}
// Secondary preference for stronger defence once the component is saturated.
// Missing metrics stay unknown in the gate. This is only a search heuristic.
export function goalProgress(metrics,minimums) {
  const rows=Object.entries(minimums??{}).filter(([,v])=>Number.isFinite(v)&&v>0);
  if(!rows.length)return null;
  const ratios=rows.map(([k,min])=>Number.isFinite(metrics[k])?Math.max(0,Math.min(1,metrics[k]/min)):null);
  return {known:ratios.every(v=>v!=null),ratios:Object.fromEntries(rows.map(([k],i)=>[k,ratios[i]])),
    score:ratios.reduce((s,v)=>s+(v??-1),0)/ratios.length};
}
export function searchDamage(request,run) {
  const key=targetDamage(request);
  return key?components(run?.output)[key]:null;
}
