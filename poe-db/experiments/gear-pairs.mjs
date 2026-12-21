// Factorial test on a scratch XML. A positive interaction is conditional
// on this exact build. It is not evidence that the pair is a legal upgrade.
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {amplifiers,quiverProposals} from '../scripts/design-equipment-pairs.mjs';
export {quiverProposals};
import {readBuild} from '../scripts/analysis-candidates.mjs';
import {runPob} from '../scripts/pob.mjs';
import {calculatedState,verifyStateExport} from '../scripts/design-state.mjs';
import {targetConfig,targetDamage,components,targetMatches} from '../scripts/design-objectives.mjs';
import {atomicJson,readJson} from '../scripts/workspace.mjs';
import {deliveryGate} from '../scripts/build-feasibility.mjs';

export function interaction(rows){
  const values=['base','weapon','offhand','joint'].map(k=>rows[k]?.damage);
  return values.every(Number.isFinite)?values[3]-values[2]-values[1]+values[0]:null;
}
export function gearPairs(file,request,out){
  const b=readBuild(file),metric=targetDamage(request);
  if(!['ignite_dps','bleed_dps','poison_dps'].includes(metric))throw Error('Requires an explicit attack ailment goal');
  const base=b.slots.get('Weapon 2')?.split(/\r?\n/)[2];
  const quivers=quiverProposals(base,metric);
  const weapons=amplifiers(file,request);
  if(!quivers.length||!weapons.length)throw Error('No supported weapon/offhand family in the tested pool');
  if(b.groups.some(g=>g.enabled&&g.slot==='Weapon 1'&&!g.source))throw Error('Socket transfer would confound this experiment');
  fs.mkdirSync(out,{recursive:false});
  const input=fs.readFileSync(file),cache=new Map();
  function evaluate(items){
    const key=JSON.stringify(items);
    if(cache.has(key))return cache.get(key);
    const name='state-'+cache.size+'.xml',saveXml=path.join(out,name);
    const run=runPob({input,scenario:'sustained',saveXml,full:true,changes:{config:targetConfig(request),...(items.length?{replace_items:items}:{})}});
    const state=calculatedState({xml:fs.readFileSync(saveXml,'utf8'),run,scenario:'sustained'});
    const replay=verifyStateExport({state,expectedRun:run,scenario:'sustained'});
    const gate=deliveryGate({state:replay.state,request});
    const o=run.output;
    const valid=replay.valid&&gate.eligible&&!gate.payment_warnings?.length&&targetMatches(request,run.config)&&
      run.main_skill?.name===request.skill&&state.checks.resources.status==='pass'&&
      ['Fire','Cold','Lightning'].every(k=>o[k+'Resist']>=75);
    const r={xml:name,calculation_id:run.calculation_id,config:run.config,damage:components(o)[metric],ehp:o.TotalEHP,
      warnings:run.engine_warnings,unparsed:run.unparsed_item_modifiers,custom:run.unparsed_custom_mods,
      supports:run.applied_supports,resources:state.checks.resources,valid,gate,replay:replay.valid,
      failures:state.validation.failures,resists:['Fire','Cold','Lightning','Chaos'].map(k=>o[k+'Resist'])};
    cache.set(key,r);return r;
  }
  const trials=[];
  for(const q of quivers)for(const w of weapons){
    const weapon=w.changes.replace_items[0],offhand={slot:'Weapon 2',text:q.text};
    const rows={base:evaluate([]),weapon:evaluate([weapon]),offhand:evaluate([offhand]),joint:evaluate([weapon,offhand])};
    trials.push({weapon:w.generated,offhand:q,rows,interaction:interaction(rows),all_valid:Object.values(rows).every(r=>r.valid)});
  }
  const result={metric,patch:'3.30',scope:'conditional factorial probe only; request thresholds, costs and acquisition not certified',
    training_eligible:false,states:cache.size,trials};
  atomicJson(path.join(out,'report.json'),result);
  return result;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [, ,file,request,out]=process.argv;
  if(!out)throw Error('Use gear-pairs.mjs <xml> <request.json> <new directory>');
  const report=gearPairs(file,readJson(request),out);
  for(const t of report.trials)console.log(t.weapon.name,t.offhand.influence,t.interaction,t.all_valid);
}
