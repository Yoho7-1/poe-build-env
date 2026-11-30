import {marketContext} from './market-context.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { operationLock } from './operation-lock.mjs';
export { operationLock } from './operation-lock.mjs';
import { atomicJson, readJson, safeId, projectRoot, flags, resolveBaseXml } from './workspace.mjs';
import { runtimeFingerprint } from './learning.mjs';
import { selectedModel } from './model-order.mjs';
import { validateRequest, assertSupportedCriteria } from './design-blueprint.mjs';

function provenance() {
  const context = createHash('sha256');
  const visit = file => {
    if (!fs.existsSync(file)) return;
    if (fs.statSync(file).isDirectory()) { for (const name of fs.readdirSync(file).sort()) visit(path.join(file,name)); }
    else if (/\.(xml|json|jsonl)$/.test(file)) context.update(path.relative(projectRoot,file)).update(fs.readFileSync(file));
  };
  for (const rel of ['research/lab/cards','research/lab/corpus','research/lab/ledger.jsonl']) visit(path.join(projectRoot,rel));
  return createHash('sha256').update(JSON.stringify({runtime:runtimeFingerprint(),model:selectedModel(),context:context.digest('hex')})).digest('hex');
}
const base = root => path.join(root, 'research/lab/jobs');
const fileFor = (root,id) => path.join(base(root),safeId(id),'job.json');
export function createJob(request, {root=projectRoot, budgetCalcs=100, limit=1, screen=4, wallTimeMs=null}={}) {
  request=validateRequest(structuredClone(request));
  for(const key of ['local_prices','local_plans'])if(typeof request[key]==='string')request[key]=readJson(path.resolve(request[key]));
  for (const value of [budgetCalcs,limit,screen]) if(!Number.isSafeInteger(value)||value<1) throw Error('Job limits must be positive integers');
  if(wallTimeMs!=null&&(!Number.isSafeInteger(wallTimeMs)||wallTimeMs<1))throw Error('Wall time must be a positive integer or null');
  marketContext({request,data:request.local_prices??null});
  request.local_base_xml=resolveBaseXml(request.local_base_xml);
  const inputBindings=(Array.isArray(request.local_base_xml)?request.local_base_xml:request.local_base_xml?[request.local_base_xml]:[]).map(file=>({file,sha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex')}));
  const id=randomUUID();
  const job={schema:'poe-design-job/1',id,request,input_bindings:inputBindings,limits:{budget_calcs:budgetCalcs,limit,screen,wall_time_ms:wallTimeMs},provenance:provenance(),status:'created',stage:'candidates',stages:{},result:null,created_at:new Date().toISOString(),limitations:['Generation checkpoints completed screening groups and architectures; interrupted units are omitted with reserved calculations retained.','Shared logical PoB evaluation reservations include cache lookups, auxiliary calls and explicit variants; interrupted batch reservations are retained. Unbounded node_power is omitted. Stop/deadline prevent new dispatch; active calls settle cooperatively.']};
  atomicJson(fileFor(root,id),job);return job;
}
export function readJob(id,root=projectRoot){return readJson(fileFor(root,id));}
export function runJob(id,{root=projectRoot,execute}={}){
  const release=operationLock(root);
  try {
    const job=readJob(id,root),save=()=>atomicJson(fileFor(root,id),job);
    if(job.status==='done')return job;
    if(job.request.local_base_xml&&!job.input_bindings)throw Error('Legacy local job has no input binding; create a new job');
    for(const input of job.input_bindings??[])if(!fs.existsSync(input.file)||createHash('sha256').update(fs.readFileSync(input.file)).digest('hex')!==input.sha256)throw Error('Job input XML changed; create a new job');
    if(job.provenance!==provenance())throw Error('Job source/model fingerprint changed; create a new job');
    if(job.status==='running'||job.status==='failed')throw Error('Interrupted or failed stage: use retry to explicitly authorize repeating unfinished work');
    const dir=path.dirname(fileFor(root,id));
    for(const stage of ['candidates','generate']){
      if(job.stages[stage]?.status==='done')continue;
      if(fs.existsSync(path.join(dir,'stop'))){job.status='stopped';save();return job;}
      job.status='running';job.stage=stage;save();
      try{
        if(stage==='generate')assertSupportedCriteria(job.request);
        const result=execute(stage,job,path.join(dir,stage));
        atomicJson(path.join(dir,stage+'.json'),result);
        job.stages[stage]={status:'done',artifact:stage+'.json'};
        if(stage==='generate')job.result=stage+'.json';
        if(result.status==='partial'){job.stages[stage].status='partial';job.status='stopped';job.error=result.reason;save();return job;}
        job.status='ready';save();
      }catch(e){job.status=e.stopped?'stopped':'failed';job.error=e.message;save();if(e.stopped)return job;throw e;}
    }
    job.status='done';job.stage=null;save();return job;
  }finally{release();}
}
function jobProgress(job) {
  const file=path.join(path.dirname(fileFor(projectRoot,job.id)),'generate','checkpoint.json');
  if(!fs.existsSync(file))return null;
  const c=readJson(file);
  return {artifact:'generate/checkpoint.json',used:c.engine_used??null,legacy_stage_used:c.used,progress:c.progress??null,best_verified:c.best_verified,units:Object.fromEntries(Object.entries(c.steps).map(([k,v])=>[k,v.status==='running'?'interrupted_or_running':v.status]))};
}
export function jobCommand(args,execute){
  const {positional:[op,id],options}=flags(args,['request','budget-calcs','limit','screen','wall-time-ms'],[]);
  if(op==='create') {if(!options.request)throw Error('--request required');return createJob(readJson(path.resolve(options.request)),{budgetCalcs:Number(options['budget-calcs']??100),limit:Number(options.limit??1),screen:Number(options.screen??4),wallTimeMs:options['wall-time-ms']==null?null:Number(options['wall-time-ms'])});}
  if(op==='run'||op==='resume')return runJob(id,{execute});
  if(op==='stop'){const job=readJob(id);fs.writeFileSync(path.join(path.dirname(fileFor(projectRoot,id)),'stop'),'');return {id:job.id,stop_requested:true,boundary:'next PoB call or batch dispatch slot; active calls settle'};}
  if(op==='retry'){
    const release=operationLock();try{const job=readJob(id);if(job.status==='done')return job;job.status='ready';delete job.error;fs.rmSync(path.join(path.dirname(fileFor(projectRoot,id)),'stop'),{force:true});atomicJson(fileFor(projectRoot,id),job);return job;}finally{release();}
  }
  if(op==='status'){const job=readJob(id);return {...job,checkpoint:jobProgress(job)};}
  if(op==='result'){const job=readJob(id);return job.result?readJson(path.join(path.dirname(fileFor(projectRoot,id)),job.result)):{id:job.id,status:job.status,result:null,checkpoint:jobProgress(job)};}
  throw Error('Use design job create|run|resume|status|stop|retry|result');
}
