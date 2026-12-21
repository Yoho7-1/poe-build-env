import {targetMatches,componentKeys,goalProgress,targetDamage} from './design-objectives.mjs';
import {finalSupportEvidence} from './final-support-evidence.mjs';
import {createHash} from 'node:crypto';
import {withOperation} from './operation-lock.mjs';
import {readBuild} from './analysis-candidates.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {deliveryGate} from './build-feasibility.mjs';
import {balancedScore} from './design-metrics.mjs';
import {atomicJson,projectRoot,readJson} from './workspace.mjs';
import {quoteRequests,quoteDraft,marketReferences,craftPricedRequests,craftBudgetReport} from './price-finalize.mjs';
import {craftPricingOptions} from './rare-craft-price.mjs';
import {quoteKit,kitManifest} from './price-ledger.mjs';
import {priceTieBreak,confirmedPositions,TIE_BREAK_DEFAULTS} from './rare-replacement.mjs';
import {optimizeBuild} from './design-optimize.mjs';

// A prototype is a separate handoff, never an affordable selection. Exact saved
// state and caller hard filters are mandatory; only named monetary rejections
// may be deferred. Unknown checks remain visible and cannot certify delivery.
// Diagnostic XML only. Never hand a numeric miss to certification or delivery.
export function nearestMiss(rows,request){
 if(!targetDamage(request))return null;
 const pool=[];
 for(const row of rows??[]){
  const misses=row.failures?.filter(f=>f.code.startsWith('minimum_'))??[];
  if(!misses.length||misses.some(f=>f.status!=='fail'))continue;
  const grade=goalProgress(row.metrics,request.minimum_requirements);
  if(!grade?.known)continue;
  const v=row.export_verification;
  if(!v?.valid||!v.state_file||!row.xml)continue;
  const state=readJson(path.resolve(projectRoot,v.state_file));
  if(!targetMatches(request,state.scenario?.config)||state.key!==v.key||
     state.xml!==fs.readFileSync(path.resolve(projectRoot,row.xml),'utf8')||
     state.checks?.resources?.status!=='pass')continue;
  const failures=row.failures.filter(f=>!misses.includes(f)&&f.code!=='delivery_gate_unconfirmed');
  const gate=deliveryGate({state,request,failures,ledger:row.budget?.complete_kit});
  if(!gate.eligible||gate.payment_warnings?.length)continue;
  pool.push({id:row.id,xml:row.xml,state_key:v.key,grade,metrics:row.metrics,misses,status:'numeric_requirements_failed',certified:false});
 }
 return pool.sort((a,b)=>b.grade.score-a.grade.score||a.id.localeCompare(b.id))[0]??null;
}
export function prototypeHandoff(rows,request){
 const monetary=new Set(['budget_not_verified','complete_budget_unconfirmed','delivery_gate_unconfirmed','local_packages_unconfirmed']);
 const pool=[];
 for(const row of rows??[]){
  const verification=row.export_verification;
  const stateFile=row.state_file??verification?.state_file;
  if(!(row.export_valid??verification?.valid)||!stateFile||!row.xml)continue;
  try{
   const state=readJson(path.resolve(projectRoot,stateFile));
   if(state.xml!==fs.readFileSync(path.resolve(projectRoot,row.xml),'utf8')||state.key!==(row.state_key??verification?.key))continue;
   const failures=(row.failures??[]).filter(f=>!monetary.has(f.code));
   if(!targetMatches(request,state.scenario?.config))continue;
   if(componentKeys.some(k=>request.minimum_requirements?.[k]!=null&&(!Number.isFinite(row.metrics?.[k])||row.metrics[k]<request.minimum_requirements[k])))continue;
   const gate=deliveryGate({state,request,ledger:row.ledger??row.budget?.complete_kit,failures});
   if(!gate.admissible)continue;
   // Older generation reports retained only the rounded components. Prefer
   // the score calculated before rounding whenever it is available.
   const m=row.metrics??{};
   const metrics={...m,balanced:m.balanced??balancedScore(m.boss_dps,m.ehp)};
   pool.push({...row,metrics,state_key:state.key,prototype_gate:gate,certified:false});
  }catch{continue;}
 }
 const priority=request.preferences?.priority??'balanced';
 if(!pool.length)return null;
 // An unconfirmed kit can be shown if it is the only option. It must not
 // displace one already verified within the requested budget.
 const eligible=pool.filter(r=>r.prototype_gate.eligible);
 const candidates=eligible.length?eligible:pool;
 const cost=r=>{
  const ledger=r.ledger??r.budget?.complete_kit;
  return ['within_budget','priced'].includes(ledger?.status)?ledger.exact_chaos?.high:null;
 };
 const value=r=>priority==='cost'?cost(r):r.metrics?.[priority];
 candidates.sort((a,b)=>{
  const x=value(a),y=value(b);
  const order=Number.isFinite(x)?Number.isFinite(y)?(priority==='cost'?1:-1)*(x-y):-1:Number.isFinite(y)?1:0;
  return order||String(a.state_key).localeCompare(String(b.state_key))||String(a.id).localeCompare(String(b.id));
 });
 // Wave 4 (O): among handoffs within the threshold of the strongest, prefer more confirmed price positions.
 const tie=request.price_tie_break??{};
 if(priority!=='cost'&&tie.enabled!==false&&candidates.length>1){
  const tb=priceTieBreak(candidates,{metric:priority,threshold:tie.threshold??TIE_BREAK_DEFAULTS.threshold,valueOf:r=>r.metrics?.[priority]??null,ehpOf:r=>r.metrics?.ehp??null,confirmedOf:r=>confirmedPositions(r.ledger??r.budget?.complete_kit)?.confirmed??null});
  return {...tb.order[0],price_tie_break:tb.record};
 }
 return candidates[0];
}

export function robustnessMatches(r,xml,state){
 return r?.xml_sha256===createHash('sha256').update(xml).digest('hex')&&r.baseline?.engine!=null&&r.baseline?.contract!=null&&JSON.stringify(r.baseline.engine)===JSON.stringify(state.versions?.engine)&&r.baseline.contract===state.versions?.contract&&r.baseline.scenario===state.scenario?.name&&JSON.stringify(r.baseline.config)===JSON.stringify(state.scenario?.config);
}
export function workflow(options){return withOperation(()=>workflowUnlocked(options));}
function workflowUnlocked({request,out,generationCalcs=600,refinementCalcs=24,run,localPrices=null,generationLimit=3,generationScreen=6,generationSeed='none'}){
 if(!Number.isInteger(generationLimit)||generationLimit<1||generationLimit>3||!Number.isInteger(generationScreen)||generationScreen<generationLimit||generationScreen>24||!['none','both','only'].includes(generationSeed))throw Error('Invalid bounded generation selection');
 for(const n of [generationCalcs,refinementCalcs])if(!Number.isInteger(n)||n<4)throw Error('Workflow stage limits must be integers >= 4');
 if(request.robustness&&(!Number.isInteger(request.robustness.budget_calcs)||request.robustness.budget_calcs<3))throw Error('Workflow robustness budget_calcs must be an integer >= 3');
 craftPricingOptions(request);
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
 // IDs such as local-0 repeat across stages. Bind the stage verdict to its
 // exact validated state, even if a later refinement loses the comparison.
 const certifiedStates=new Set();
 const remember=r=>{
  if(r?.status!=='done'||!r.certified||r.selected==null)return;
  const p=r.prototypes.find(row=>row.id===r.selected);
  const key=p?.state_key??p?.export_verification?.key;
  if(key)certifiedStates.add(key);
 };
 let result=stage(request.local_base_xml?'refinement':'generation',request,request.local_base_xml?refinementCalcs:generationCalcs);
 remember(result);
 let candidate=prototypeHandoff(result?.prototypes,request);
 if(!candidate&&result?.status==='done'&&!request.local_base_xml){
  report.closest=nearestMiss(result.prototypes,request);
  if(report.closest)fs.copyFileSync(path.resolve(projectRoot,report.closest.xml),path.join(dir,'closest.xml'));
 }
 if(candidate&&!request.local_base_xml&&result?.status==='done'){
  const alternatives=[],groups=new Map();
  // One architecture can have a cheap and a full evaluation: its best prototype represents it.
  for(const row of result.prototypes??[]){const identity=JSON.stringify([row.ascendancy??row.blueprint?.ascendancy,row.skill??row.blueprint?.damage_chain?.source?.skill??row.xml,row.direction?.strategy]);groups.set(identity,[...(groups.get(identity)??[]),row]);}
  for(const rows of groups.values()){const handoff=prototypeHandoff(rows,request);if(handoff)alternatives.push(handoff);}
  const count=Math.min(3,alternatives.length,Math.floor(refinementCalcs/8));
  report.refinement_allocation={policy:'equal distinct verified architectures',budget:refinementCalcs,available:alternatives.length,evaluated:0,planned:count,omitted:alternatives.slice(count).map(r=>({xml:r.xml,reason:'bounded refinement allocation'}))};save();
  const retained=[candidate];
  for(let i=0;i<count;i++){
   const next={...request,local_base_xml:alternatives[i].xml};
   atomicJson(path.join(dir,`refinement-request-${i}.json`),next);
   result=stage('refinement-'+i,next,Math.floor(refinementCalcs/count));
   remember(result);
   report.refinement_allocation.evaluated++;
   retained.push(...(result?.prototypes??[]));candidate=prototypeHandoff(retained,request)??candidate;
   if(!result||result.status!=='done'){report.refinement_allocation.omitted.push(...alternatives.slice(i+1,count).map(r=>({xml:r.xml,reason:'earlier refinement incomplete'})));break;}
  }
 }
 if(candidate){
  fs.copyFileSync(path.resolve(projectRoot,candidate.xml),path.join(dir,'prototype.xml'));
  const state=readJson(path.resolve(projectRoot,candidate.state_file??candidate.export_verification.state_file));
  atomicJson(path.join(dir,'prototype-state.json'),state);
  // Spend only known unused stage allocation; diagnostic never removes a candidate.
  const used=report.stages.map(s=>s.calculations?.used);
  const planned=request.local_base_xml?refinementCalcs:generationCalcs+refinementCalcs;
  const remaining=used.every(Number.isFinite)?Math.max(0,planned-used.reduce((a,b)=>a+b,0)):0;
  try{report.final_support_evidence=finalSupportEvidence({xml:fs.readFileSync(path.join(dir,'prototype.xml')),state,budgetCalcs:Math.min(6,remaining)});}
  catch(e){report.final_support_evidence={policy:'shadow',status:'unknown',reason:e.message,budget:{limit:0,used:0}};}
  atomicJson(path.join(dir,'final-support-evidence.json'),report.final_support_evidence);
  report.prototype='prototype.xml';report.prototype_gate=candidate.prototype_gate;report.metrics=candidate.metrics;report.price_tie_break=candidate.price_tie_break??null;
  // Optional bounded post-generation search. The optimized XML is kept as a
  // separate candidate until it has gone through the same replay, feasibility,
  // acquisition and robustness gates as the selected prototype.
  report.optimization={status:'omitted',reason:'not_requested'};
  if(request.optimization?.enabled){
   const odir=path.join(dir,'optimization');fs.mkdirSync(odir,{recursive:true});
   const optXml=path.join(odir,'optimized.xml');
   try{
    const o=optimizeBuild({file:path.join(dir,'prototype.xml'),out:optXml,scenario:'sustained',metric:request.optimization.metric??'balanced',rounds:request.optimization.rounds??1,keep:request.optimization.keep??0.97,phases:request.optimization.phases??['tree','supports','items'],maxSwaps:request.optimization.max_swaps??2,limit:request.optimization.limit??12,minGain:request.optimization.min_gain??0.5,maxChaos:request.optimization.max_chaos??null});
    let gates={status:'omitted',reason:o.result_valid?'not_run':'invalid_result'};
    if(o.result_valid&&o.result_state){
     const optimizedState=readJson(path.resolve(projectRoot,o.result_state));
     const optimizedLedger=quoteKit(kitManifest(optXml,{requiredWeaponSets:request.acquisition?.required_weapon_sets??[]}),localPrices,{request,budgetChaos:request.budget?.currency==='chaos'?request.budget.amount??null:null});
     const optimizedGate=deliveryGate({state:optimizedState,ledger:optimizedLedger,request});
     atomicJson(path.join(odir,'ledger.json'),optimizedLedger);
     gates={status:'checked',delivery:optimizedGate,ledger:{status:optimizedLedger.status,exact_chaos:optimizedLedger.exact_chaos??null,unknown:optimizedLedger.unknown?.length??null},robustness:{status:'not_run',reason:'requires separate workflow recheck'}};
     atomicJson(path.join(odir,'gate.json'),gates);
    }
    report.optimization={status:o.result_valid?'done':'failed',report:o,xml:o.result_valid?'optimization/optimized.xml':null,state_file:o.result_state??null,gates,recommendation:o.result_valid&&o.applied>0?(gates.delivery?.admissible?'requires_full_workflow_gates':'rejected_by_delivery_gate'):'no_applied_steps'};
   }catch(e){report.optimization={status:'failed',error:{name:e.name,message:e.message}};}
  }
  // Wave 4 (M): the generator prices kits without craft simulation (craft:false, ~30 s per rare); the delivered
  // prototype alone gets the full ledger with craft upper bounds and the local market context.
  try{report.budget=quoteKit(kitManifest(path.join(dir,'prototype.xml'),{requiredWeaponSets:request.acquisition?.required_weapon_sets??[]}),localPrices,{request,budgetChaos:request.budget?.currency==='chaos'?request.budget.amount??null:null});report.budget.source='delivered_prototype_full_ledger';}
  catch(e){report.budget=candidate.ledger??candidate.budget?.complete_kit??null;if(report.budget)report.budget={...report.budget,source:'generator_ledger',full_ledger_error:e.message};}
  report.robustness={status:'omitted',reason:'not_requested'};
  if(request.robustness){try{const r=robustnessReport({xml:path.join(dir,'prototype.xml'),request,out:path.join(dir,'robustness'),budgetCalcs:request.robustness.budget_calcs,...(request.robustness.mandatory_scenarios?{mandatoryScenarios:request.robustness.mandatory_scenarios}:{})});report.robustness={status:r.status,overall:r.summary.overall,request_assessment:r.request_assessment,summary:r.summary,budget:r.budget,xml_sha256:r.xml_sha256,baseline:r.baseline,request:r.request};}catch(e){report.robustness={status:'failed',reason:e.message};}}
  report.coverage={replay:candidate.export_verification??{status:'unknown'},mechanics:state.checks?.mechanics??{status:'unknown'},scenarios:report.robustness,acquisition:state.checks?.acquisition??{status:'unknown'},request_fit:{status:candidate.prototype_gate.eligible?'pass':'unknown',gate:candidate.prototype_gate}};
  // Informational poe.ninja references from the local snapshot (no network); never a quote or a budget pass.
  const market={league:request.league??null,platform:request.platform??null};
  // Craft-backed rare estimates (opt-in by request): per-rare craft_price rows and an estimated kit verdict, never a quote.
  const qr=craftPricedRequests(marketReferences(quoteRequests([{...candidate,index:0,ledger:report.budget}]),{...market,request}),{request,market});
  report.craft_budget=craftBudgetReport(qr,report.budget,{request,budgetChaos:request.budget?.currency==='chaos'?request.budget.amount??null:null});
  report.craft_estimates=qr.craft_pricing?craftEstimateCounts(qr):{status:'omitted',reason:'craft_pricing_not_requested'};atomicJson(path.join(dir,'quote-requests.json'),qr);atomicJson(path.join(dir,'quote-draft.json'),quoteDraft(qr,{league:request.league??null,platform:request.platform??null}));
  report.status=report.stages.some(s=>s.status==='failed'||s.status==='partial')?'partial':'unconfirmed';
  const finalGate=deliveryGate({state,ledger:report.budget,request,partial:report.status==='partial'});
  report.delivery_gate=finalGate;
  if(certifiedStates.has(state.key)&&finalGate.certified&&!report.budget?.full_ledger_error&&
     report.robustness?.status==='done'&&report.robustness.overall==='pass'&&
     robustnessMatches(report.robustness,fs.readFileSync(path.join(dir,'prototype.xml')),state)){
   report.selected='selected.xml';
   fs.copyFileSync(path.join(dir,'prototype.xml'),path.join(dir,'selected.xml'));
   report.certified=true;report.status='certified';
  }
  const build=readBuild(path.join(dir,'prototype.xml'));const main=build.groups.find(g=>g.index===build.main_socket_group);
  report.build={ascendancy:build.ascendancy,level:build.level,main_gems:main?.gems.filter(g=>g.enabled).map(g=>({name:g.name,level:g.level,quality:g.quality}))??[]};
  fs.writeFileSync(path.join(dir,'guide-RU.md'),prototypeGuide(report,state),'utf8');
 }else report.status=report.stages.some(s=>s.status==='failed')?'failed':'unconfirmed';
 report.calculations={stages:report.stages.map(s=>({name:s.name,budget:s.budget_calcs,used:s.calculations?.used??null})),robustness:report.robustness?.budget??null,final_support:report.final_support_evidence?.budget??null};
 report.calculations.total_used=report.calculations.stages.every(s=>Number.isFinite(s.used))&&(!request.robustness||Number.isFinite(report.robustness?.budget?.used))?report.calculations.stages.reduce((n,s)=>n+s.used,0)+(report.robustness?.budget?.used??0)+(report.final_support_evidence?.budget?.used??0):null;
 save();return report;
}
import {robustnessReport} from './design-robustness.mjs';
// Counts for the scoreboard: rare rows with a craft estimate vs unknown with a reason.
export function craftEstimateCounts(doc){
 const rows=(doc?.requests??[]).filter(r=>r.craft_price);
 const by=(f)=>rows.reduce((m,r)=>{const k=f(r);m[k]=(m[k]??0)+1;return m;},{});
 return {rares:rows.length,estimated:rows.filter(r=>r.craft_price.status==='estimated').length,complete:rows.filter(r=>r.craft_price.total?.complete).length,unknown:rows.filter(r=>r.craft_price.status!=='estimated').length,by_status:by(r=>r.craft_price.status),by_reason:by(r=>r.craft_price.reason??'none'),
  rows:rows.map(r=>({id:r.id,status:r.craft_price.status,reason:r.craft_price.reason??null,best_route:r.craft_price.best_route??null,high:r.craft_price.total?.high??null,complete:r.craft_price.total?.complete??null}))};
}

// Causal guide (E5): every number is printed with the report/state field it came from; missing -> unknown.
const guideValue=v=>v==null||(typeof v==='number'&&!Number.isFinite(v))?'unknown':typeof v==='object'?JSON.stringify(v):String(v);
const guideRef=(v,field)=>guideValue(v)+' (`'+field+'`)';
const guideReason=v=>v?.reason??(Array.isArray(v?.reasons)?v.reasons.join(', '):null);
// Missing mandatory scenarios with the robustness reason (missing_mandatory_detail): omitted with cost/left, error,
// or never planned; a bare id only when the report carries no detail.
export function missingMandatoryText(ids,detail=[]){
 const by=new Map((detail??[]).map(d=>[d.id,d]));
 return ids.map(id=>{const d=by.get(id);if(!d)return id+' (reason unknown)';
  const why=d.reason==='calculation_limit'?`calculation_limit: cost ${guideValue(d.cost)}, left ${guideValue(d.left)}`:d.reason==='error'?'error: '+String(d.error??'').slice(0,120):d.reason==='not_planned'?'not_planned (options never planned it)':String(d.reason);
  return id+' ('+why+')';}).join('; ');
}
export function prototypeGuide(report,state){
 const m=report?.metrics??{},b=report?.build??{},gate=report?.prototype_gate??null,v=state?.validation,M=(f)=>guideRef(f.split('.').reduce((o,k)=>o?.[k],m),'metrics.'+f);
 const out=[],next=[],push=(...l)=>out.push(...l);
 push('# Условный прототип','','Статус: '+guideValue(report?.status)+'. Расчёт PoB, не игровой тест. XML: prototype.xml; сценарий и диагностика: prototype-state.json. Число в скобках — поле, из которого оно взято (`metrics.*` — report.json, остальное — prototype-state.json).','',
  'Ascendancy: '+guideRef(b.ascendancy,'build.ascendancy')+'; level: '+guideRef(b.level,'build.level')+'.','');
 // Skill and supports
 const gems=b.main_gems??[],sup=v?.applied_supports;
 push('## Навык и supports','','Main group (`build.main_gems`, level/quality): '+(gems.length?gems.map(g=>g.name+' '+guideValue(g.level)+'/'+guideValue(g.quality)).join(' + '):'unknown')+'.',
  'Supports, которые PoB применил (`validation.applied_supports`, level/quality): '+(Array.isArray(sup)?(sup.length?sup.map(s=>s.name+' '+guideValue(s.level)+'/'+guideValue(s.quality)).join(', '):'нет'):'unknown')+'. Список относится к Supports выбранного действия; utility и другие active skills требуют отдельной проверки.','');
 // Damage
 const expl=Array.isArray(m.explosions)?m.explosions:null;
 push('## Урон и область метрик','','- Boss DPS: '+M('boss_dps')+'; rare DPS: '+M('rare_dps')+'.','- Область DPS: '+M('dps_scope')+(m.dps_basis!==undefined?'; basis: '+M('dps_basis'):'')+'. FullDPS и CombinedDPS имеют разную область; сравнивать только при одинаковой области.',
  '- Boss time to kill, s: '+M('boss_ttk_s')+'; clear score: '+M('clear_score')+'.',
  '- Взрывы при убийстве (`metrics.explosions`): '+(expl?(expl.length?expl.map(e=>typeof e==='string'?e:[e.source,guideValue(e.chance)+'%',guideValue(e.pct_life)+'% life',e.type].join(' ')).join('; '):'нет'):'unknown')+'.',
  '- Масштабирование урона: вклад Supports проверяется отдельно в final-support-evidence.json; applied count не доказывает силу связки. Разложение DPS по дереву/предметам — unknown.','');
 // Resources
 const rc=state?.checks?.resources,R=f=>m[f]==null&&rc?.[f]!=null?guideRef(rc[f],"checks.resources."+f):M(f);
 push('## Ресурсы','','- Частота использования, принятая моделью, /s: '+M('resource_use_rate')+' (по умолчанию continuous PoB; меньшая частота требует evidence).',
  '- Mana: cost '+R('mana_cost')+', unreserved '+R('mana_unreserved')+'.','- Баланс маны при принятой частоте, /s: '+R('mana_sustain')+'; при непрерывном использовании на скорости PoB: '+M('mana_sustain_continuous')+'.',
  '- Восстановление жизни минус life cost, /s: '+M('life_cost_sustain')+' (unknown также у навыков без life cost).',
  '- Upkeep/gameplay sustain: '+guideValue(rc?.assessment?.upkeep?.status)+' / '+guideValue(rc?.assessment?.gameplay_sustain)+'. Utility/upstream costs: not_modelled.',
  '- Условная граница paid events/s только от regeneration: '+guideValue(rc?.assessment?.rate_boundary?.paid_events_per_second)+'. Approximation для exact XML, без leech/on-hit, recharge и utility; фактическая частота обновления/установки unknown.',
  '- Continuous балансы всех ресурсов (`checks.resources.assessment.continuous`): '+guideValue(rc?.assessment?.continuous)+'. Mana pass отдельно не доказывает ES/gameplay sustain.',
  '- Проверка `checks.resources`: '+guideValue(rc?.status)+(rc?.basis?' — '+rc.basis:'')+'.',
  '- Leech и on hit PoB считает по одной цели; в картах при нескольких целях восстановление выше (до потолка leech), но это не моделируется. Мана-флаконы не засчитаны.','');
 for(const f of ['mana_sustain','mana_sustain_continuous','life_cost_sustain'])if(typeof m[f]==='number'&&m[f]<0)next.push('Устранить отрицательный баланс ресурса: '+M(f)+' (дешевле навык, больше регенерации/leech или меньше частота).');
 // Defence
 push('## Защита','','- EHP: '+M('ehp')+'; life: '+M('life')+(m.energy_shield!==undefined?'; energy shield: '+M('energy_shield'):'')+'.',
  '- Самый слабый max hit: '+M('weakest_max_hit')+', тип '+M('weakest_type')+'.'+(m.max_hit&&typeof m.max_hit==='object'?' По типам: '+Object.keys(m.max_hit).map(k=>k+' '+M('max_hit.'+k)).join(', ')+'.':''),
  '- Hits to die (rare): '+M('hits_to_die_rare')+(m.hits_to_die_boss!==undefined?'; boss: '+M('hits_to_die_boss'):'')+'.',
  '- Resistances: fire '+M('resists.fire')+', cold '+M('resists.cold')+', lightning '+M('resists.lightning')+', chaos '+M('resists.chaos')+'.','');
 // Checks
 const bad=Object.entries(state?.checks??{}).filter(([,c])=>c?.status!=='pass');
 push('## Проверки','');
 if(!state?.checks)push('- `checks`: unknown.');
 else if(!bad.length)push('- Все проверки `checks.*`: pass ('+guideValue(Object.keys(state.checks).length)+').');
 for(const [k,c] of bad){push('- '+k+': '+guideValue(c?.status)+(guideReason(c)?' — '+guideReason(c):'')+' (`checks.'+k+'`)');next.push('Разобрать проверку '+k+' ('+guideValue(c?.status)+').');}
 push(gate?'- Prototype gate: eligible '+guideRef(gate.eligible,'prototype_gate.eligible')+', certified '+guideRef(gate.certified,'prototype_gate.certified')+', within budget '+guideRef(gate.within_budget,'prototype_gate.within_budget')+'; failed: '+((gate.failed_checks??[]).join(', ')||'нет')+'; unknown: '+((gate.unknown_checks??[]).join(', ')||'нет')+'.':'- Prototype gate: unknown.','');
 for(const k of gate?.failed_checks??[])if(!bad.some(([n])=>n===k))next.push('Устранить failed check gate: '+k+'.');
 // Mechanics
 const mech=v?.mechanics,mbad=(mech?.checks??[]).filter(c=>c.status==='fail'||c.status==='unknown'||c.status==='warn');
 push('## Механики','');
 if(!Array.isArray(mech?.checks))push('- `validation.mechanics`: unknown.');
 else{push('- Итог (`validation.mechanics.counts`): '+guideValue(mech.counts)+'.');for(const c of mbad){push('- '+c.id+': '+c.status+' — '+guideValue(c.evidence));next.push('Механика '+c.id+' ('+c.status+'): '+guideValue(c.evidence));}if(!mbad.length)push('- fail/unknown/warn: нет. Это не доказывает поддержку механик вне карточек.');}
 push('');
 // PoB diagnostics
 const list=(a,f)=>Array.isArray(a)?(a.length?a.map(f).join('; '):'нет'):'unknown';
 push('## Диагностика PoB','','- Engine warnings (`validation.engine_warnings`): '+list(v?.engine_warnings,w=>typeof w==='string'?w:JSON.stringify(w))+'.',
  '- Unparsed item modifiers (`validation.unparsed_item_modifiers`): '+list(v?.unparsed_item_modifiers,u=>(u.slot?u.slot+': ':'')+(u.unparsed??u.line))+'. Эти строки PoB не учёл.',
  '- Unparsed custom mods (`validation.unparsed_custom_mods`): '+list(v?.unparsed_custom_mods,u=>typeof u==='string'?u:(u.line??JSON.stringify(u)))+'.','');
 if(v?.engine_warnings?.length)next.push('Проверить engine warnings ('+guideRef(v.engine_warnings.length,'validation.engine_warnings.length')+').');
 if(v?.unparsed_item_modifiers?.length)next.push('Проверить влияние неразобранных строк ('+guideRef(v.unparsed_item_modifiers.length,'validation.unparsed_item_modifiers.length')+').');
 // Robustness
 const rb=report?.robustness,rs=rb?.summary;
 push('## Robustness','');
 if(!rb||rb.status==='omitted')push('- omitted'+(rb?.reason?' — '+rb.reason:'')+'. Устойчивость к сценариям не проверена.');
 else{push('- Status: '+guideRef(rb.status,'robustness.status')+'; overall: '+guideRef(rs?.overall??rb.overall,'robustness.summary.overall')+(rb.reason?' — '+rb.reason:'')+'.');
  const cr=Object.entries(rs?.criteria??{});push('- Criteria: '+(cr.length?cr.map(([k,c])=>k+' '+guideValue(c?.status??c)).join(', '):'нет критериев в запросе')+'.');
  const missing=rb.request_assessment?.missing_mandatory??rs?.missing_mandatory??[];
  if(missing.length)push('- Missing mandatory: '+missingMandatoryText(missing,rb.request_assessment?.missing_mandatory_detail)+'.');
  push('- Map mods to avoid: '+((rs?.map_mods_to_avoid??[]).join(', ')||'нет')+'; caution: '+((rs?.map_mods_caution??[]).join(', ')||'нет')+'.');
  if((rs?.overall??rb.overall)!=='pass')next.push('Robustness overall '+guideValue(rs?.overall??rb.overall)+': задать mandatory scenarios с критериями и пересчитать.');}
 push('');
 // Cost and tradeoffs
 const bu=report?.budget,unk=Array.isArray(bu?.unknown)?bu.unknown.length:null,rng=(o,f)=>o&&typeof o==='object'?guideRef(o.low,f+'.low')+'–'+guideRef(o.high,f+'.high'):guideRef(null,f);
 push('## Стоимость и компромиссы','');
 if(!bu)push('- Бюджет и стоимость: unknown (`budget`).');
 else push('- Status: '+guideRef(bu.status,'budget.status')+'; бюджет запроса, chaos: '+guideRef(bu.budget_chaos,'budget.budget_chaos')+'.','- Exact chaos: '+rng(bu.exact_chaos,'budget.exact_chaos')+'; estimated chaos: '+rng(bu.estimated_chaos,'budget.estimated_chaos')+'.',...(bu.exact_breakdown?['- Из них подтверждено снимком poe.ninja (не quote пользователя), chaos: '+rng(bu.exact_breakdown.market_snapshot_confirmed,'budget.exact_breakdown.market_snapshot_confirmed')+'; оценкой крафта (верхняя граница), chaos: '+rng(bu.exact_breakdown.craft_upper_bound_confirmed,'budget.exact_breakdown.craft_upper_bound_confirmed')+'.']:[]),'- Компонентов без цены: '+guideRef(unk,'budget.unknown.length')+'.');
 push('- Неизвестная цена не равна нулю: сумма выше — нижняя граница известной части. Route estimates не являются exact delivered quotes.');
 const cb=report?.craft_budget;
 if(cb&&cb.status!=='omitted')push('- Оценка через крафт (craft-lab-v2, не quote, не confirmed): '+guideRef(cb.status,'craft_budget.status')+(cb.reason?' — '+cb.reason:'')+'; craft '+rng(cb.by_mode?.craft,'craft_budget.by_mode.craft')+', buy '+rng(cb.by_mode?.buy,'craft_budget.by_mode.buy')+'; k '+guideValue(cb.k?.provenance)+'.');
 if(JSON.stringify(bu??{}).includes('inconsistent_currency_conversion'))push('- inconsistent_currency_conversion: Chaos и Divine не сводятся в один бюджет.');
 if(gate?.within_budget===false)push('- Соответствие бюджету запроса не подтверждено (`prototype_gate.within_budget` = false): цена части комплекта unknown или выше бюджета.');
 push('');
 if(!bu||unk)next.push('Заполнить quote-draft.json по quote-requests.json: датированные delivered variants, league/platform, acquisition.');
 // Stages
 push('## Стадии','','- Endgame: сценарий расчёта '+guideRef(state?.scenario?.name??state?.checks?.scenarios?.name,'scenario.name')+'.','- Ранние карты: omitted — отдельный расчёт стадии не сохранён.','- Campaign/progression: omitted — способа проверить нет; не выдумывать.','');
 // Next steps
 push('## Следующие шаги','',...(next.length?next.map((s,i)=>(i+1)+'. '+s):['Failed/unknown пунктов нет; следующий шаг — игровой тест.']),'','После изменения XML повторить расчёт и quote requests. Выбор не доказывает глобальный оптимум.','');
 return out.join('\n');
}
