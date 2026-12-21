// Diagnostic for channel + trigger links. Probe each actual selection on
// identical exported XML. Do not equate PoB's continuous rates with a rotation.
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {decodeBuild,runPob} from '../scripts/pob.mjs';
import {resourceModel} from '../scripts/analysis-core.mjs';

// Conditional stress only. Recovery belongs to the player, never sum it
// across actions. Do not mix different resource pools or infer a missing rate.
export function jointDrain(rows){
  if(rows.length!==2||!rows.some(x=>x.channel&&!x.triggered)||!rows.some(x=>x.triggered&&!x.channel))return null;
  const out={};
  for(const [name,key] of [['Mana','mana'],['Life','life'],['ES','es']]){
    const rates=rows.map(x=>x.costs[name]?.continuous);
    const resources=rows.map(x=>x.resources[key]);
    const regen=resources.map(x=>x?.regen_known?x.recovery.regen:null);
    const pools=resources.map(x=>x?.payment?.available_pool);
    const cost=rates.every(Number.isFinite)?rates[0]+rates[1]:null;
    const same=Number.isFinite(regen[0])&&regen[0]===regen[1]&&Number.isFinite(pools[0])&&pools[0]===pools[1];
    out[name]={cost_per_second:cost,shared_regen:same?regen[0]:null,
      regen_minus_cost:same&&cost!=null?regen[0]-cost:null};
  }
  return {basis:'simultaneous continuous rates; gross regeneration once; no leech, on-hit, degeneration or utility timing',resources:out};
}

export function selectAction(xml,group,index){
  if(![group,index].every(i=>Number.isSafeInteger(i)&&i>0))throw Error('Invalid group or action index');
  const sets=xml.match(/<SkillSet\b/g)??[];
  if(sets.length!==1)throw Error('Requires one exported skill set');
  let i=0,found=false;
  const result=xml.replace(/<Skill\b[^>]*>/g,header=>{
    if(++i!==group)return header;
    if(!/\bmainActiveSkill="\d+"/.test(header))throw Error('Missing active index');
    found=true;
    return header.replace(/\b(mainActiveSkill(?:Calcs)?)="\d+"/g,(_,name)=>name+'="'+index+'"');
  });
  if(!found)throw Error('No matching socket group');
  return result;
}

export function inspectCycle(input,calculate=runPob){
  const {xml}=decodeBuild(input);
  const primary=calculate({input:xml,scenario:'sustained',full:true});
  const group=primary.selection.main_socket_group;
  const actions=primary.active_skills?.filter(s=>s.group===group&&!s.disabled)??[];
  if(actions.length<2||actions.length>8)throw Error('Requires 2 to 8 active actions in the selected link');
  const rows=[];
  const observed=new Set();
  for(let i=1;i<=actions.length;i++){
    const run=calculate({input:selectAction(xml,group,i),scenario:'sustained',full:true});
    const action=run.active_skills?.find(s=>s.main&&s.group===group);
    if(!action||!actions.some(a=>a.id===action.id)||observed.has(action.id)||
        run.selection?.main_socket_group!==group||run.config?.enemyIsBoss!==primary.config?.enemyIsBoss||
        run.config?.configSnipeStages!==primary.config?.configSnipeStages)throw Error('Ambiguous or changed action selection');
    observed.add(action.id);
    const o=run.output;
    rows.push({action:action.name,id:action.id,channel:action.channel,triggered:action.triggered,
      calculation_id:run.calculation_id,resources:resourceModel(o),costs:Object.fromEntries(
        ['Mana','Life','ES'].map(k=>[k,{event:o[k+'Cost']??null,continuous:o[k+'PerSecondCost']??null}])),
      channel_time:o.ChannelTimeToTrigger??null,rate:o.Speed??null,ignite_duration:o.IgniteDuration??null,
      applied_supports:run.applied_supports?.map(x=>x.name),warnings:run.engine_warnings,
      unparsed_items:run.unparsed_item_modifiers,unparsed_custom:run.unparsed_custom_mods});
  }
  return {patch:'3.30',engine:primary.engine.version,scenario:primary.scenario,config:primary.config,rows,
    stress:jointDrain(rows),status:'conditional',payment_schedule:'unknown',gameplay_sustain:'unknown',training_eligible:false};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  if(!process.argv[2])throw Error('Use action-cycle.mjs <export.xml>');
  console.log(JSON.stringify(inspectCycle(fs.readFileSync(process.argv[2])),null,2));
}
