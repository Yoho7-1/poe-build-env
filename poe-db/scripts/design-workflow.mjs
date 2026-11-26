import {createHash} from 'node:crypto';
import {withOperation} from './operation-lock.mjs';
import {readBuild} from './analysis-candidates.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {deliveryGate} from './build-feasibility.mjs';
import {atomicJson,projectRoot,readJson} from './workspace.mjs';
import {quoteRequests,quoteDraft} from './price-finalize.mjs';

// A prototype is a separate handoff, never an affordable selection. Exact saved
// state and caller hard filters are mandatory; only named monetary rejections
// may be deferred. Unknown checks remain visible and cannot certify delivery.
export function prototypeHandoff(rows,request){
 const monetary=new Set(['complete_budget_unconfirmed','delivery_gate_unconfirmed','local_packages_unconfirmed']);
 const pool=[];
 for(const row of rows??[]){
  const verification=row.export_verification;
  const stateFile=row.state_file??verification?.state_file;
  if(!(row.export_valid??verification?.valid)||!stateFile||!row.xml)continue;
  try{
   const state=readJson(path.resolve(projectRoot,stateFile));
   if(state.xml!==fs.readFileSync(path.resolve(projectRoot,row.xml),'utf8')||state.key!==(row.state_key??verification?.key))continue;
   const failures=(row.failures??[]).filter(f=>!monetary.has(f.code));
   const gate=deliveryGate({state,request,ledger:row.ledger??row.budget?.complete_kit,failures});
   if(!gate.admissible)continue;
   pool.push({...row,prototype_gate:gate,certified:false});
  }catch{continue;}
 }
 const priority=request.preferences?.priority??'boss_dps';
 const cost=r=>r.ledger?.status==='within_budget'||r.ledger?.status==='priced'?r.ledger.exact_chaos?.high:null;
 const value=r=>priority==='cost'?cost(r):r.metrics?.[priority];
 pool.sort((a,b)=>{const x=value(a),y=value(b);return x==null?y==null?0:1:y==null?-1:(priority==='cost'?1:-1)*(x-y);});
 return pool[0]??null;
}

export function robustnessMatches(r,xml,state){
 return r?.xml_sha256===createHash('sha256').update(xml).digest('hex')&&r.baseline?.engine!=null&&r.baseline?.contract!=null&&JSON.stringify(r.baseline.engine)===JSON.stringify(state.versions?.engine)&&r.baseline.contract===state.versions?.contract&&r.baseline.scenario===state.scenario?.name&&JSON.stringify(r.baseline.config)===JSON.stringify(state.scenario?.config);
}
export function workflow(options){return withOperation(()=>workflowUnlocked(options));}
function workflowUnlocked({request,out,generationCalcs=40,refinementCalcs=12,run,localPrices=null,generationLimit=3,generationScreen=6,generationSeed='both'}){
 if(!Number.isInteger(generationLimit)||generationLimit<1||generationLimit>3||!Number.isInteger(generationScreen)||generationScreen<generationLimit||generationScreen>24||!['none','both','only'].includes(generationSeed))throw Error('Invalid bounded generation selection');
 for(const n of [generationCalcs,refinementCalcs])if(!Number.isInteger(n)||n<4)throw Error('Workflow stage limits must be integers >= 4');
 if(request.robustness&&(!Number.isInteger(request.robustness.budget_calcs)||request.robustness.budget_calcs<3))throw Error('Workflow robustness budget_calcs must be an integer >= 3');
 const dir=path.resolve(out);if(fs.existsSync(path.join(dir,'report.json')))throw Error('Workflow output already exists; use a new directory');
 fs.mkdirSync(dir,{recursive:true});
 const report={analysis:'design_workflow',status:'running',generation_selection:{limit:generationLimit,screen:generationScreen,seed:generationSeed},request,stages:[],selected:null,prototype:null,certified:false};
 const save=()=>atomicJson(path.join(dir,'report.json'),report);
 atomicJson(path.join(dir,'request.json'),request);save();
 const stage=(name,req,cap)=>{
  const entry={name,status:'running',budget_calcs:cap};report.stages.push(entry);save();
  try{const r=run({request:{...req,robustness:undefined},out:path.join(dir,name),budgetCalcs:cap,localPrices,lab:false,limit:generationLimit,screen:generationScreen,seed:generationSeed});if(!r||!['done','partial'].includes(r.status)||!Array.isArray(r.prototypes))throw Error('Stage returned a missing or invalid report');entry.calculations=r.calculations??null;entry.status=r.status;entry.reason=r.reason??null;entry.report=path.relative(projectRoot,path.join(dir,name,'report.json'));save();return r;}
  catch(e){entry.status='failed';entry.error={name:e.name,message:e.message,code:e.code??null};
   const durable=path.join(dir,name,'report.json');
   if(fs.existsSync(durable)){try{const r=readJson(durable);if(Array.isArray(r.prototypes)){entry.report=path.relative(projectRoot,durable);entry.recovered=true;entry.calculations=r.calculations??null;save();return {...r,status:'partial'};}}catch{}}
   save();return null;}
 };
 let result=stage(request.local_base_xml?'refinement':'generation',request,request.local_base_xml?refinementCalcs:generationCalcs);
 let candidate=prototypeHandoff(result?.prototypes,request);
 if(candidate&&!request.local_base_xml&&result?.status==='done'){
  const alternatives=[],seen=new Set();
  for(const row of result.prototypes??[]){const handoff=prototypeHandoff([row],request);if(!handoff)continue;const identity=JSON.stringify([row.ascendancy??row.blueprint?.ascendancy,row.skill??row.blueprint?.damage_chain?.source?.skill??row.xml]);if(seen.has(identity))continue;seen.add(identity);alternatives.push(handoff);}
  const count=Math.min(3,alternatives.length,Math.floor(refinementCalcs/8));
  report.refinement_allocation={policy:'equal distinct verified architectures',budget:refinementCalcs,available:alternatives.length,evaluated:0,planned:count,omitted:alternatives.slice(count).map(r=>({xml:r.xml,reason:'bounded refinement allocation'}))};save();
  const retained=[candidate];
  for(let i=0;i<count;i++){
   const next={...request,local_base_xml:alternatives[i].xml};
   atomicJson(path.join(dir,`refinement-request-${i}.json`),next);
   result=stage('refinement-'+i,next,Math.floor(refinementCalcs/count));
   report.refinement_allocation.evaluated++;
   retained.push(...(result?.prototypes??[]));candidate=prototypeHandoff(retained,request)??candidate;
   if(!result||result.status!=='done'){report.refinement_allocation.omitted.push(...alternatives.slice(i+1,count).map(r=>({xml:r.xml,reason:'earlier refinement incomplete'})));break;}
  }
 }
 if(candidate){
  fs.copyFileSync(path.resolve(projectRoot,candidate.xml),path.join(dir,'prototype.xml'));
  const state=readJson(path.resolve(projectRoot,candidate.state_file??candidate.export_verification.state_file));
  atomicJson(path.join(dir,'prototype-state.json'),state);
  report.prototype='prototype.xml';report.prototype_gate=candidate.prototype_gate;report.metrics=candidate.metrics;
  report.budget=candidate.ledger??candidate.budget?.complete_kit??null;
  report.robustness={status:'omitted',reason:'not_requested'};
  if(request.robustness){try{const r=robustnessReport({xml:path.join(dir,'prototype.xml'),request,out:path.join(dir,'robustness'),budgetCalcs:request.robustness.budget_calcs,...(request.robustness.mandatory_scenarios?{mandatoryScenarios:request.robustness.mandatory_scenarios}:{})});report.robustness={status:r.status,overall:r.summary.overall,summary:r.summary,budget:r.budget,xml_sha256:r.xml_sha256,baseline:r.baseline,request:r.request};}catch(e){report.robustness={status:'failed',reason:e.message};}}
  report.coverage={replay:candidate.export_verification??{status:'unknown'},mechanics:state.checks?.mechanics??{status:'unknown'},scenarios:report.robustness,acquisition:state.checks?.acquisition??{status:'unknown'},request_fit:{status:candidate.prototype_gate.eligible?'pass':'unknown',gate:candidate.prototype_gate}};
  const qr=quoteRequests([{...candidate,index:0,ledger:report.budget}]);atomicJson(path.join(dir,'quote-requests.json'),qr);atomicJson(path.join(dir,'quote-draft.json'),quoteDraft(qr,{league:request.league??null,platform:request.platform??null}));
  report.status=report.stages.some(s=>s.status==='failed'||s.status==='partial')?'partial':'unconfirmed';
  if(result?.status==='done'&&result?.certified===true&&result?.selected===candidate.id&&report.robustness?.status==='done'&&report.robustness?.overall==='pass'&&robustnessMatches(report.robustness,fs.readFileSync(path.join(dir,'prototype.xml')),state)){report.selected='selected.xml';fs.copyFileSync(path.join(dir,'prototype.xml'),path.join(dir,'selected.xml'));report.certified=true;report.status='certified';}
  const build=readBuild(path.join(dir,'prototype.xml'));const main=build.groups.find(g=>g.index===build.main_socket_group);
  report.build={ascendancy:build.ascendancy,level:build.level,main_gems:main?.gems.filter(g=>g.enabled).map(g=>({name:g.name,level:g.level,quality:g.quality}))??[]};
  fs.writeFileSync(path.join(dir,'guide-RU.md'),prototypeGuide(report,state),'utf8');
 }else report.status=report.stages.some(s=>s.status==='failed')?'failed':'unconfirmed';
 report.calculations={stages:report.stages.map(s=>({name:s.name,budget:s.budget_calcs,used:s.calculations?.used??null})),robustness:report.robustness?.budget??null};
 report.calculations.total_used=report.calculations.stages.every(s=>Number.isFinite(s.used))&&(!request.robustness||Number.isFinite(report.robustness?.budget?.used))?report.calculations.stages.reduce((n,s)=>n+s.used,0)+(report.robustness?.budget?.used??0):null;
 save();return report;
}
import {robustnessReport} from './design-robustness.mjs';

export function prototypeGuide(report,state){
 const n=v=>v==null?'unknown':typeof v==='number'?v.toLocaleString('en-US',{maximumFractionDigits:2}):String(v);
 const metrics=Object.entries(report.metrics??{}).filter(([,v])=>v==null||typeof v==='number').map(([k,v])=>'- '+k+': '+n(v)).join('\n');
 const checks=Object.entries(state.checks??{}).map(([k,v])=>'- '+k+': '+v.status+(v.reason?' — '+v.reason:'')).join('\n');
 const warnings=state.run?.engine_warnings??state.engine_warnings??[];
 return '# Условный прототип\n\nСтатус: '+report.status+'. Расчёт PoB, не игровой тест. XML: prototype.xml; точный сценарий и диагностика: prototype-state.json.\n\nAscendancy: '+report.build.ascendancy+'; level: '+report.build.level+'. Main group: '+report.build.main_gems.map(g=>g.name+' '+g.level+'/'+g.quality).join(' + ')+'.\n\nИзмеренные показатели сохранённой конструкции:\n\n'+metrics+'\n\nПроверки ресурсов, защиты и механик:\n\n'+checks+'\n\nRobustness: '+(report.robustness?.status??'omitted')+'. Условия uptime, applied supports и unparsed modifiers проверяйте в prototype-state.json; непроверенные условия не подтверждены. Engine warnings: '+(warnings.length?warnings.map(w=>typeof w==='string'?w:JSON.stringify(w)).join('; '):'смотрите диагностику сохранённого state')+'. Campaign и промежуточная progression omitted.\n\nСтоимость и acquisition: '+(report.budget?.status??'unknown')+'. Неизвестная цена не равна нулю. Заполните quote-draft.json по quote-requests.json: датированные delivered variants, количество, league/platform и операции acquisition. Route estimates не являются exact delivered quotes.\n\nСледующие действия: устранить failed/unknown checks и feasibility actions в state, подтвердить цены и acquisition, затем выполнить mandatory robustness scenarios. После изменения XML повторить расчёт и quote requests. Выбор не доказывает глобальный оптимум; фактические альтернативы и ограничения сохранены в reports этапов.\n';
}
