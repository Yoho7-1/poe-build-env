// Joint proposals on scratch kits. Never treat a legal PoB state as proof
// of acquisition. The caller still runs socket packing, export and delivery gates.
import {pairPlans} from './design-equipment-pairs.mjs';
import {utilityPaymentWarnings} from './build-feasibility.mjs';
import {resourceModel,selectedDamage} from './analysis-core.mjs';
import {components,goalProgress,targetDamage,searchDamage} from './design-objectives.mjs';
import {cannotPay,sustainOf,unmetAttrs} from './design-layers.mjs';

export function paymentPlans(changes,gems) {
  const groups=changes.skills.add_groups, [main,...utility]=groups;
  const byName=new Map([...gems.values()].map(g=>[g.name,g]));
  const reserving=utility.filter(g=>g.gems.some(x=>byName.get(x.name)?.types?.includes('HasReservation')));
  const alternatives=[[],...reserving.slice(0,3).map(g=>[g]),...(reserving.length>1?[reserving]:[])];
  const plans=[];
  const propose=(link,remove,edit)=>plans.push({kind:'payment',edit,removed:remove.flatMap(g=>g.gems.map(x=>x.name)),
    changes:{...changes,skills:{...changes.skills,add_groups:[link,...utility.filter(g=>!remove.includes(g))]}}});
  for(const drop of alternatives.slice(1))propose(main,drop,null);
  for(const name of ['Inspiration','Lifetap']){
    const gem=byName.get(name);
    if(!gem?.is_support||!gem.pob_known||gem.eligibility!=='released_in_client'||main.gems.some(x=>x.name===name))continue;
    for(const i of [main.gems.length-1,main.gems.length-2].filter(i=>i>0)){
      const link={...main,gems:main.gems.map((g,j)=>j===i?{name,level:Math.min(gem.natural_max_level??20,20),quality:20}:g)};
      for(const remove of [alternatives[0],...(reserving.length?[reserving]:[])])propose(link,remove,{from:main.gems[i].name,to:name});
    }
  }
  return plans;
}
export function equipmentPlans(changes,t,request){
  if(!targetDamage(request)||request.budget?.amount!=null)return [];
  const sources=(changes.tree?.allocate??[]).map(id=>t.nodes.get(+id))
    .filter(n=>n?.stats.some(s=>/per Corrupted Item Equipped|for each Corrupted Item Equipped/i.test(s)));
  if(!sources.length)return [];
  const items=changes.replace_items??[], eligible=items.filter(i=>/^(Helmet|Body Armour|Gloves|Boots|Weapon [12]|Ring [12]|Belt|Amulet)$/.test(i.slot)
    &&/^Rarity: RARE$/im.test(i.text)&&!/^Corrupted$|^Mirrored$|^Split$|^Unmodifiable$/im.test(i.text));
  // Corruption after crafting, anoint and physical socket layout, no changed
  // implicit assumed. Preserve existing modifiers. Acquisition remains unknown.
  return [...new Set([eligible.length,Math.floor(eligible.length/2)])].filter(Boolean).map(count=>{
    const chosen=eligible.slice(0,count);
    return {kind:'equipment_state',sources:sources.map(n=>n.name),slots:chosen.map(i=>i.slot),
      acquisition:'unknown',condition:'no-change corruption after sockets, implicits and anoint',
      changes:{...changes,replace_items:items.map(i=>chosen.includes(i)?{...i,text:i.text.trimEnd()+'\nCorrupted'}:i)}};
  });
}
export function payable(run){
  if(!run?.output||run.error||cannotPay(run)||!(sustainOf(run)>=0))return false;
  const model=resourceModel(run.output);
  return ['mana','life','es'].every(k=>!(model[k].cost_per_s>0)||
    (Number.isFinite(model[k].net)&&model[k].net>=0&&model[k].payment.affordable!==false));
}
export function assessPackage(run,changes,initial,request) {
  if(!run?.output||run.error)return {valid:false,reason:run?.error??'omitted'};
  const names=new Set((run.applied_supports??[]).map(s=>s.name));
  const o=run.output;
  const metrics={...components(o),life:o.Life,energy_shield:o.EnergyShield,ehp:o.TotalEHP,
    physical_max_hit:o.PhysicalMaximumHitTaken,fire_max_hit:o.FireMaximumHitTaken,
    cold_max_hit:o.ColdMaximumHitTaken,lightning_max_hit:o.LightningMaximumHitTaken,
    chaos_max_hit:o.ChaosMaximumHitTaken,spell_suppression:o.SpellSuppressionChance,
    block:o.BlockChance,spell_block:o.SpellBlockChance,mana_sustain:sustainOf(run)};
  const initialOutput=initial?.output??{};
  const initialMetrics={...components(initialOutput),life:initialOutput.Life,energy_shield:initialOutput.EnergyShield,
    ehp:initialOutput.TotalEHP,physical_max_hit:initialOutput.PhysicalMaximumHitTaken,
    fire_max_hit:initialOutput.FireMaximumHitTaken,cold_max_hit:initialOutput.ColdMaximumHitTaken,
    lightning_max_hit:initialOutput.LightningMaximumHitTaken,chaos_max_hit:initialOutput.ChaosMaximumHitTaken,
    spell_suppression:initialOutput.SpellSuppressionChance,block:initialOutput.BlockChance,
    spell_block:initialOutput.SpellBlockChance};
  const priority=request.preferences?.priority??'balanced';
  const defensiveKeys=['ehp','life','energy_shield','physical_max_hit','fire_max_hit','cold_max_hit',
    'lightning_max_hit','chaos_max_hit','spell_suppression','block','spell_block'];
  const defenseRegression=(priority==='balanced'||priority==='ehp'||priority==='weakest_max_hit')
    ?defensiveKeys.find(k=>Number.isFinite(initialMetrics[k])&&Number.isFinite(metrics[k])&&metrics[k]<initialMetrics[k])
    :null;
  const reason=!payable(run)?'resources':utilityPaymentWarnings(run.engine_warnings).length?'utility_payment':unmetAttrs(run).length?'attributes':
    changes.skills.add_groups[0].gems.slice(1).some(g=>!names.has(g.name))?'inactive_support':
    ['Fire','Cold','Lightning'].some(k=>!(o[k+'Resist']>=Math.min(75,initial.output[k+'Resist']??75)))?'resistance':
    !(selectedDamage(run).value>0)?'no_damage':null;
  const goal=goalProgress(metrics,request.minimum_requirements);
  const component=searchDamage(request,run);
  const dps=targetDamage(request)?component:selectedDamage(run).value;
  const capped=Math.min(dps??0,request.minimum_requirements?.[targetDamage(request)]??Infinity);
  const score=priority==='ehp'?o.TotalEHP:priority==='boss_dps'?selectedDamage(run).value:
    Math.sqrt(capped*(o.TotalEHP??0));
  return {valid:!reason&&!defenseRegression,reason:reason??(defenseRegression?`defense_regression:${defenseRegression}`:null),metrics,goal,score,calculation_id:run.calculation_id};
}

export function probePackages({changes,run,gems,t,request,batch,limit,file}) {
  const baseline=assessPackage(run,changes,run,request);
  const pairs=pairPlans(file,changes,request);
  const variants=pairs.filter(p=>p.weapon&&p.offhand).flatMap(({changes,weapon,offhand})=>
    equipmentPlans(changes,t,request).map(p=>({...p,kind:'equipment_pair_state',weapon,offhand})));
  const unpaid=new Set(utilityPaymentWarnings(run.engine_warnings).flatMap(w=>w.skills));
  const groups=changes.skills.add_groups;
  const keep=groups.filter((g,i)=>!i||!g.gems.some(x=>unpaid.has(x.name)));
  const fixes=keep.length===groups.length?[]:[{kind:'utility_payment',removed:groups.filter(g=>!keep.includes(g)).flatMap(g=>g.gems.map(x=>x.name)),
    changes:{...changes,skills:{...changes.skills,add_groups:keep}}}];
  const plans=[...fixes,...(!payable(run)?paymentPlans(changes,gems):[]),...equipmentPlans(changes,t,request),...pairs,...variants];
  if(!plans.length)return null;
  const unique=[...new Map(plans.map(p=>[JSON.stringify(p.changes),p])).values()];
  const shortlist=unique.slice(0,Math.max(0,limit));
  const results=batch(shortlist.map(p=>p.changes));
  const trials=shortlist.map(({changes,...detail})=>{
    const r=results.get?.(changes);
    return {changes,run:r,detail:{...detail,...assessPackage(r,changes,run,request)}};
  });
  const rank=(a,b)=>(b.goal?.score??0)-(a.goal?.score??0)||b.score-a.score;
  const best=trials.filter(x=>x.detail.valid&&(!baseline.valid||rank(x.detail,baseline)<0))
    .sort((a,b)=>rank(a.detail,b.detail))[0];
  return {changes:best?.changes??changes,run:best?.run??run,evidence:{baseline,
    selected:best?.detail??null,attempts:trials.map(x=>x.detail),omitted:unique.length-shortlist.length,
    training_eligible:false,scope:'conditional PoB package, not an isolated causal effect'}};
}
