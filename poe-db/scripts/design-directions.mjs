// Hypotheses for candidate generation only. Stat IDs (including level-dependent
// stats with null static values) identify direction, never numeric scale.
import {targetDamage} from './design-objectives.mjs';

export function gemEdges(data) {
  const edges=[];
  for(const s of data?.static?.stats??[]){
    const id=s?.id??'';
    const match=/^(?:skill_|spell_|attack_skills_have_)?(added|base)_(fire|cold|lightning|chaos|physical)_damage(?:_to_attacks)?(?:_equal_to)?_%_(?:of_)?maximum_(life|mana|energy_shield)$/.exec(id);
    if(match)edges.push({from:match[3],to:match[2]+'_'+match[1],stat:id});
    if(/^skill_\w+_damage_%_to_convert_to_\w+$/.test(id))edges.push({from:'base_damage',to:'conversion',stat:id});
  }
  for(const q of data?.static?.quality_stats??[]){
    if(/Maximum Stages/i.test(q.stat))edges.push({from:'quality',to:'maximum_stages',stat:q.stat});
    if(/more Damage with Ignite/i.test(q.stat))edges.push({from:'quality',to:'ignite_more',stat:q.stat});
  }
  return edges;
}

const patterns={
  ignite_dps:/ignite|burning damage|fire damage over time|damage over time multiplier/i,
  poison_dps:/poison|chaos damage over time|damage over time multiplier/i,
  bleed_dps:/bleed|physical damage over time|damage over time multiplier/i,
  total_dot_dps:/damage over time/i,
  life:/increased maximum Life/i, mana:/increased maximum Mana/i, energy_shield:/increased maximum Energy Shield/i
};
export function directedAxes(gem,request,strategy) {
  if(gem.types?.some(t=>t==='Minion'||t==='CreatesMinion'))return [];
  const goal=targetDamage(request);
  if(!goal||strategy==='coverage')return [];
  const keys=[goal,...(gem.edges??[]).map(e=>e.from)];
  return [...new Set(keys)].filter(k=>patterns[k]).map(k=>({
    axis:'target:'+k,pattern:patterns[k],weight:k===goal?3:strategy==='reach'?5:2
  }));
}

// Scan the compatible pool before tag truncation. No claim that a modifier
// applies until PoB has measured the link and reported applied supports.
export function directedSupports(pool,request){
  const key=targetDamage(request);
  if(!patterns[key])return [];
  const score=s=>patterns[key].test([s.name,...(s.modText??[])].join('\n'))?1:0;
  return pool.filter(score);
}

export function diverseStarts(chosen,screened,limit,budget) {
  const out=[...chosen];
  const capacity=Math.min(limit,Math.floor(budget/450));
  for(const row of chosen) {
    const alternatives=screened.filter(r=>r.id===row.id&&r.tree_strategy!==row.tree_strategy&&r.screen_dps>0&&!r.screen_failure);
    for(const a of alternatives.sort((x,y)=>y.screen_quality-x.screen_quality)){
      if(out.length>=capacity)return out;
      out.push({...a,id:a.id+'--'+a.tree_strategy});
    }
  }
  return out;
}
