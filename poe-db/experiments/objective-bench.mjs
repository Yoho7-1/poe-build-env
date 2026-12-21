// Run from the project root. Private exhibits are written only under the
// specified trial directory. Expects the same frozen manifest for both versions.
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {runPob} from '../scripts/pob.mjs';
import {components,goalProgress,targetConfig,targetMatches} from '../scripts/design-objectives.mjs';
import {readJson,atomicJson,projectRoot} from '../scripts/workspace.mjs';
import {calculatedState} from '../scripts/design-state.mjs';
import {deliveryGate} from '../scripts/build-feasibility.mjs';

const [op,root,version,...ids]=process.argv.slice(2);
if(!['run','score'].includes(op)||!root||!/^[-a-z0-9]+$/i.test(version??''))throw Error('Use run|score <directory> <version> [ids...]');
const manifest=readJson(path.join(root,'manifest.json'));
const digest=value=>createHash('sha256').update(value).digest('hex');
const rows=[];
for(const [id,,,generation,refinement] of manifest.tasks){
  if(ids.length&&!ids.includes(id))continue;
  const dir=path.join(root,version+'-'+id);
  const input=path.join(root,id+'.json'),request=readJson(input);
  const logFile=dir+'-log.json';
  if(op==='run'){
    if(fs.existsSync(dir))throw Error('Choose a fresh version for '+dir);
    const start=Date.now();
    const p=spawnSync(process.execPath,['poe-db/scripts/agent.mjs','design','workflow',
      '--request',input,'--out',dir,'--generation-seed','none','--generation-calcs',String(generation),
      '--refinement-calcs',String(refinement)],{cwd:projectRoot,encoding:'utf8'});
    atomicJson(logFile,{seconds:(Date.now()-start)/1000,status:p.status,stdout:p.stdout,stderr:p.stderr});
    if(p.status!==0)throw Error(p.stderr||'workflow failed');
    continue;
  }
  const workflow=readJson(path.join(dir,'report.json'));
  const r=readJson(path.join(dir,'generation/report.json'));
  if(r.calculations?.budget!==generation||workflow.generation_selection?.seed!=='none')throw Error('Incompatible budget/seed '+id);
  const candidates=[];
  for(const p of r.prototypes){
    if(!p.xml||!p.export_verification?.valid){candidates.push({id:p.id,valid:false,error:p.error??p.reason??'missing_verified_export'});continue;}
    const xml=fs.readFileSync(path.resolve(projectRoot,p.xml),'utf8');
    const saved=readJson(path.resolve(projectRoot,p.export_verification.state_file));
    if(saved.key!==p.export_verification.key||saved.xml!==xml)throw Error('Stale export '+p.id);
    // Evaluation only. No replay XML or results are fed back to the search.
    const run=runPob({input:xml,scenario:'sustained',changes:{config:targetConfig(request)},full:true});
    const state=calculatedState({xml,run,scenario:'sustained',authorItems:saved.author_items});
    const remaining=p.failures.filter(f=>!f.code.startsWith('minimum_')&&f.code!=='delivery_gate_unconfirmed');
    const gate=deliveryGate({state,request,failures:remaining,ledger:p.budget?.complete_kit});
    const m={...components(run.output),life:run.output.Life,ehp:run.output.TotalEHP};
    const progress=goalProgress(m,request.minimum_requirements);
    const resources=state.checks.resources.status;
    const valid=gate.eligible&&resources==='pass'&&!gate.payment_warnings?.length&&targetMatches(request,run.config)&&
      !run.config?.customMods?.trim()&&!run.unparsed_custom_mods?.length;
    candidates.push({id:p.id,valid,resources,gate,progress,metrics:m,fit:valid&&progress.known&&progress.score===1,
      sha256:digest(xml),xml:p.xml,engine:run.engine.version,calculation_id:run.calculation_id,
      config:run.config,applied:run.applied_supports?.map(x=>x.name),warnings:run.engine_warnings,
      unparsed:run.unparsed_item_modifiers,unparsed_custom:run.unparsed_custom_mods,failures:p.failures.map(f=>f.code),
      physical:run.output.PhysicalMaximumHitTaken,resists:['Fire','Cold','Lightning','Chaos'].map(k=>run.output[k+'Resist']),
      points:run.budget,resource_detail:state.checks.resources,acquisition:state.checks.acquisition,training_eligible:false});
  }
  const best=candidates.filter(x=>x.valid).sort((a,b)=>b.progress.score-a.progress.score||a.id.localeCompare(b.id))[0];
  const row={id,version,seconds:readJson(logFile).seconds,workflow:workflow.status,prototype:workflow.prototype,
    unknown_prices:workflow.budget?.unknown?.length??null,priced:workflow.budget?.status??null,
    generation:r.calculations,workflow_calls:workflow.calculations.total_used,stages:r.stages,best:best?.id??null,
    fit:best?.fit??false,candidates};
  rows.push(row);
  const key=Object.keys(request.minimum_requirements).find(k=>k.endsWith('_dps'));
  console.log(id,row.generation.used,candidates.length,row.best,key,best?.metrics[key],best?.metrics.ehp,row.fit,row.prototype);
}
if(op==='score')atomicJson(path.join(root,version+'-scores.json'),{manifest_sha256:digest(fs.readFileSync(path.join(root,'manifest.json'))),rows});
