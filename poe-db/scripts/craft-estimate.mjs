// Craft route estimates for rare acquisition records (S3). Runs the pinned Craft Lab v2
// model on the craftsim scenario exported by rareAcquisition(); no crafting rule lives here.
// The episode loop mirrors craft-lab v2 train() exactly (same per-episode seed derivation,
// same createSession/step/meets calls), so `craftsim train` with the same scenario, policy,
// seed, episodes and max steps reports the same outcomes; this module additionally keeps the
// per-episode spend so a distribution can be reported.
//
// Output is a model estimate: cost class `estimated` (or `unknown`), never `exact`, never a
// budget verdict. Costs stay in craftsim's own currency counts; a Chaos figure appears only
// when every spent currency has an exact dated quote in the local price snapshot.
import {createHash} from 'node:crypto';
import {loadCatalog} from '../experiments/craft-lab/v2/catalog.mjs';
import {createSession,step,meets,validateCondition,model} from '../experiments/craft-lab/v2/session.mjs';
import {baseOf} from '../experiments/craft-lab/v2/catalog.mjs';
import {pool,tierInfo,essenceEquivalentTier} from '../experiments/craft-lab/v2/draw.mjs';
import {itemTags} from '../experiments/craft-lab/v2/item.mjs';
import {normalizeAction} from '../experiments/craft-lab/v2/actions.mjs';
import {rules} from '../experiments/craft-lab/v2/rules.mjs';
import {benchFinish,withBenchFinish,craftRoutes} from '../experiments/craft-lab/v2/routes.mjs';

let cached=null;const catalog=()=>cached??=loadCatalog();
export const POLICIES=Object.freeze({
 // Generic reforge route: Alchemy from normal, then Chaos until the target holds.
 alch_chaos:[{when:{rarity:'normal'},action:'Orb of Alchemy'},{action:'Chaos Orb'}],
});
export const LIMITS=Object.freeze({episodes:[1,2000],max_steps:[1,500],total_steps:20000});
const SCHEMA='poe-craft-estimate/1';
const INTERPRETATION='Conditional Monte Carlo under the declared craft-lab-v2 model; not a game test. Natural targets use min_tier by type, not exact rolls. Required bench crafts are simulated with affix compatibility/capacity rules; no arithmetic bench surcharge. Market availability and a complete delivered-item price are not established.';

// Simulation scenario of an acquisition:
// 1. the base name resolved to a catalog id when it is ambiguous (legacy and current quivers share a name): the base
//    implicits listed by the acquisition pick the id; unresolved ambiguity throws;
// 2. natural targets moved to the scale of craft-lab min_tier. Appraisal numbers tiers among the tiers the base can
//    roll at the delivered item level (tier_scope base_ilvl); meets() numbers them on the item-level-100 ladder. Below
//    the top tier's level the two differ (T1 at ilvl 84 is T2 at 100), and the raw number asks for a mod the item
//    cannot roll. The target becomes the delivered mod's own position on the 100 ladder: "at least as good as
//    delivered". targetScale() lists the translation.
export const resolvedScenario=(acquisition,cat=catalog())=>scenarioOf(acquisition,cat).scenario;
export const targetScale=(acquisition,cat=catalog())=>scenarioOf(acquisition,cat).moved;
function scenarioOf(acquisition,cat){
 let sc=acquisition?.craftsim_scenario;if(!sc?.item?.base)return {scenario:sc,moved:[]};
 let ambiguous=false;try{baseOf(cat,sc.item.base);}catch(e){if(!/Ambiguous base name/.test(e.message))throw e;ambiguous=true;}
 if(ambiguous){
  const want=(acquisition.operations??[]).filter(o=>o.op==='implicit'&&o.source==='base').map(o=>o.mod).sort().join('|');
  const name=String(sc.item.base).toLowerCase(),cls=(acquisition.operations??[]).find(o=>o.op==='base')?.item_class;
  const hits=[...cat.bases.values()].filter(b=>b.name.toLowerCase()===name&&(!cls||b.item_class===cls)&&[...(b.implicits??[])].sort().join('|')===want);
  if(hits.length!==1)throw Error('Ambiguous base name; implicits do not pick one id: '+sc.item.base);
  sc={...sc,item:{...sc.item,base:hits[0].id}};
 }
 const natural=(acquisition.operations??[]).filter(o=>o.op==='natural_affix'&&o.tier_scope==='base_ilvl'&&o.tier!=null);
 if(!natural.length||!sc.target?.all?.length)return {scenario:sc,moved:[]};
 let item;try{item=createSession(cat,{item:sc.item,seed:1}).item;}catch{return {scenario:sc,moved:[]};}
 const tags=itemTags(cat,item),moved=[];
 const all=sc.target.all.map(entry=>{
  if(!entry.min_tier)return entry;
  return {...entry,min_tier:entry.min_tier.map(t=>{
   const op=t.type&&natural.find(o=>o.type===t.type&&o.tier===t.tier),mod=op&&cat.mods.get(op.mod);
   const at100=mod?tierInfo(cat,item,mod,tags,100).tier:null;
   if(at100==null||at100===t.tier)return t;
   moved.push({type:t.type,mod:op.mod,tier_base_ilvl:t.tier,tier_ilvl100:at100});return {...t,tier:at100};
  })};
 });
 return {scenario:moved.length?{...sc,target:{...sc.target,all}}:sc,moved};
}
const quantile=(sorted,q)=>sorted.length?sorted[Math.min(sorted.length-1,Math.ceil(sorted.length*q)-1)]:null;
function spread(rows,names){
 const out={};for(const n of names){const v=rows.map(r=>r[n]??0).sort((a,b)=>a-b);out[n]={mean:v.reduce((a,b)=>a+b,0)/Math.max(1,v.length),p50:quantile(v,0.5),p95:quantile(v,0.95),max:v.at(-1)??null};}
 return out;
}
function wilson(k,n){const p=k/n,z=1.959963984540054,d=1+z*z/n,c=(p+z*z/(2*n))/d,h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d;return [Math.max(0,c-h),Math.min(1,c+h)];}
function resolvePolicy(policy){
 if(policy==null)return {id:'alch_chaos',rules:POLICIES.alch_chaos};
 if(typeof policy==='string'){if(!Object.hasOwn(POLICIES,policy))throw Error('Unknown policy: '+policy+' (known: '+Object.keys(POLICIES).join(', ')+')');return {id:policy,rules:POLICIES[policy]};}
 if(Array.isArray(policy))return {id:'custom',rules:structuredClone(policy)};
 throw Error('policy must be a known id or an array of craftsim policy rules');
}
// Chaos value only from exact dated Currency quotes; anything else keeps the counts alone.
export function toChaos(counts,prices){
 if(!prices)return {chaos:null,reason:'no_price_context'};
 if(prices.inconsistent_categories?.has?.('Currency'))return {chaos:null,reason:'inconsistent_currency_conversion'};
 let chaos=0;const basis=[],missing=[],unavailable=[],now=prices.now??Date.now();
 for(const [name,n] of Object.entries(counts)){
  if(!n)continue;
  if(name==='Chaos Orb'){chaos+=n;continue;}
  const q=prices.quote({kind:'currency',name});
  const fresh=Number.isFinite(Date.parse(q?.date))&&Date.parse(q.date)<=now&&now-Date.parse(q.date)<=7*86400000&&!(q.warnings??[]).some(w=>w.code==='stale_snapshot');
  if(q?.cost_class!=='exact'||!Number.isFinite(q.chaos)||!fresh){missing.push(name);unavailable.push({currency:name,reason:q?.cost_class==='exact'&&!fresh?'currency_quote_date_unconfirmed':'currency_price_unknown',date:q?.date??null});continue;}
  chaos+=n*q.chaos;basis.push({currency:name,chaos_each:q.chaos,date:q.date,source:q.source,confidence:q.confidence});
 }
 if(missing.length)return {chaos:null,reason:'currency_price_unknown',missing,unavailable,basis};
 return {chaos:Math.round(chaos*100)/100,basis,dates:[...new Set(basis.map(b=>b.date))]};
}

// craftEstimate(acquisition,{episodes,seed,policy,max_steps,prices})
// prices: optional {quote(component)->prices-model quote, inconsistent_categories:Set} built from
// a local priceContext; see priceAdapter().
// target: optional craftsim target override (route bench finish); then bench crafts are simulated, not added at recipe cost.
// keep_episodes: also return simulation.episode_spend [{outcome,spent}] (input of the p90 craft price, rare-craft-price.mjs).
export function craftEstimate(acquisition,{episodes=40,seed=1,policy=null,max_steps=50,prices=null,target=null,keep_episodes=false}={}){
 let pol=resolvePolicy(policy);
 const head={schema:SCHEMA,slot:acquisition?.slot??null,base:acquisition?.base??null,model:{...model},contract:null,policy:pol.id,policy_rules:pol.rules,seed,episodes,max_steps,game_validated:false};
 const bad=reason=>({...head,status:'not_estimable',reason,success_rate:null,cost:{class:'unknown',reason}});
 if(!acquisition?.craftsim_scenario)return bad('no_craftsim_scenario');
 if(!acquisition.complete)return bad('acquisition_incomplete');
 if(!acquisition.craftsim_scenario.target?.all?.length)return bad('no_tiered_natural_target');
 let sc;try{sc=resolvedScenario(acquisition);}catch(e){return bad('base_unresolved: '+e.message);}
 const moved=targetScale(acquisition);if(moved.length)head.target_scale={from:'base_ilvl',to:'item level 100 ladder (craft-lab min_tier)',moved};
 for(const [v,[lo,hi],name] of [[episodes,LIMITS.episodes,'episodes'],[max_steps,LIMITS.max_steps,'max_steps']])if(!Number.isInteger(v)||v<lo||v>hi)throw Error(`${name} must be ${lo}..${hi}`);
 if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw Error('seed must be 0..4294967295');
 if(episodes*max_steps>LIMITS.total_steps)throw Error(`episodes*max_steps must be <= ${LIMITS.total_steps}`);
 const cat=catalog();head.contract=cat.contract;
 for(const r of pol.rules){if(r.when!==undefined)validateCondition(cat,r.when);if(r.action!==undefined)normalizeAction(r.action);}
 const benchIds=(acquisition.operations??[]).filter(o=>o.op==='bench_craft').map(o=>o.mod);
 let finish=null;
 if(!target&&benchIds.length){
  const multimod=id=>cat.mods.get(id)?.stats?.some(s=>s.id==='item_generation_can_have_multiple_crafted_mods');
  finish=benchFinish(cat,sc,benchIds.filter(id=>!multimod(id)));
  if(finish.status!=='ok')return bad('bench_completion_unmodelled:'+finish.reason);
  const finished=withBenchFinish({id:pol.id,policy:pol.rules,rule_ids:[]},finish);
  pol={id:finished.id,rules:finished.policy};target=finish.target;
  head.policy=pol.id;head.policy_rules=pol.rules;
 }
 const {seed:_s,...start0}=sc,start=target?{...start0,target}:start0;
 if(target)validateCondition(catalog(),target);
 const outcomes={success:0,step_limit:0,policy_stopped:0,no_rule:0,action_rejected:0,budget_exhausted:0,destroyed:0,unique_outcome:0};
 const episodesOut=[],used=new Set(),rejected=new Map();
 for(let i=0;i<episodes;i++){
  // Same derivation as craft-lab v2 train(): episode i of batch seed S.
  const episodeSeed=createHash('sha256').update(`craft-lab-v2:${seed}:${i}`).digest().readUInt32LE(0);
  let session=createSession(cat,{...start,seed:episodeSeed}),outcome='step_limit';
  for(let j=0;j<max_steps;j++){
   if(meets(cat,session,session.initial.target)){outcome='success';break;}
   const rule=pol.rules.find(r=>r.when===undefined||meets(cat,session,r.when));
   if(!rule){outcome='no_rule';break;}
   if(rule.stop){outcome='policy_stopped';break;}
   try{session=step(cat,session,rule.action,{validate:false});}
   catch(e){outcome=e.message.startsWith('Budget exhausted:')?'budget_exhausted':'action_rejected';rejected.set(e.message,(rejected.get(e.message)??0)+1);break;}
   if(session.status!=='active'){outcome=session.status;break;}
  }
  if(meets(cat,session,session.initial.target))outcome='success';
  outcomes[outcome]++;for(const ev of session.history)for(const id of ev.rules)used.add(id);
  episodesOut.push({outcome,steps:session.revision,spent:{...session.spent}});
 }
 const names=[...new Set(episodesOut.flatMap(e=>Object.keys(e.spent)))].sort();
 const total=Object.fromEntries(names.map(n=>[n,episodesOut.reduce((a,e)=>a+(e.spent[n]??0),0)]));
 const wins=episodesOut.filter(e=>e.outcome==='success');
 // Essence-only mods count for min_tier through their essence-equivalent tier (craft-lab rule tier.essence_equivalent).
 if(pol.rules.some(r=>r.action?.type==='essence'))used.add('tier.essence_equivalent');
 const ruleRows=[...used].sort().map(id=>({id,confidence:rules[id]?.conf??'unregistered',patch:rules[id]?.patch??null}));
 const byConf={};for(const r of ruleRows)byConf[r.confidence]=(byConf[r.confidence]??0)+1;
 const bench={rows:[],total:{},complete:true,note:benchIds.length?'bench crafts simulated by the route':'no bench crafts required'};
 const simulation={outcomes,success_rate:outcomes.success/episodes,wilson_95:wilson(outcomes.success,episodes),
  steps:spread(episodesOut.map(e=>({steps:e.steps})),['steps']).steps,
  spent_all_attempts:spread(episodesOut.map(e=>e.spent),names),total_spent:total,
  rejections:[...rejected].map(([reason,count])=>({reason,count})),acquisition_cost_included:start.start_cost!=null,...(keep_episodes?{episode_spend:episodesOut.map(e=>({outcome:e.outcome,spent:e.spent}))}:{})};
 let cost;
 if(!wins.length)cost={class:'unknown',reason:'no_success_in_episodes',units:'craftsim_currency_counts',per_success:null,chaos:null,
  note:'Zero successes is not a cost; spending of failed attempts is in simulation.spent_all_attempts'};
 else{
  // Renewal estimate: all spending (failed and censored attempts included) over successes.
  const perSuccess=Object.fromEntries(names.map(n=>[n,total[n]/wins.length]));
  const withBench={...perSuccess};for(const [k,n] of Object.entries(bench.total))withBench[k]=(withBench[k]??0)+n;
  cost={class:'estimated',units:'craftsim_currency_counts',method:'renewal_ratio: total simulated spend over all episodes / completed successes',
   per_success:perSuccess,bench:bench.total,per_success_with_bench:withBench,bench_complete:bench.complete,
   successful_episode_spend:spread(wins.map(e=>e.spent),names),low_sample:wins.length<5,
   chaos:toChaos(withBench,prices)};
 }
 return {...head,status:wins.length?'estimated':'unknown',success_rate:simulation.success_rate,wilson_95:simulation.wilson_95,
  simulation,bench_crafts:bench.rows,cost,rules:ruleRows,rules_by_confidence:byConf,
  approximations:ruleRows.filter(r=>!['data','official'].includes(r.confidence)).map(r=>r.id),
  coverage:{target:'natural affix types/tiers; exact roll thresholds omitted',bench:benchIds.length?'simulated':'not_required',base_cost:start.start_cost==null?'omitted':'included',finished_item_price:false},interpretation:INTERPRETATION,never:['exact','within_budget']};
}

// Item levels of the plain (uninfluenced) BaseType feed lines of a base, ascending; [] when absent.
export function baseFeedLevels(ctx,name){
 const snap=ctx?.snapshots?.get?.('BaseType');if(!snap||!ctx.db?.prepare)return [];
 const rows=ctx.db.prepare('SELECT variant_json FROM prices WHERE snapshot_id=? AND name=? COLLATE NOCASE').all(snap.id,name);
 return [...new Set(rows.map(r=>JSON.parse(r.variant_json)).filter(v=>v?.variant==null&&Number.isFinite(v?.levelRequired)).map(v=>v.levelRequired))].sort((a,b)=>a-b);
}
// Local price adapter (read-only snapshot; no network). Returns null when no snapshot is available.
export async function priceAdapter({platform}={}){
 try{
  const {openPriceDb,priceContext,quoteNamed,quoteRare}=await import('./prices-model.mjs');
  const ctx=priceContext({db:openPriceDb(),...(platform?{platform}:{})});
  // base: BaseType snapshot line of a base at an item level (quoteRare carries base_price_chaos; its affix band is not used).
  // key: snapshot ids, so cached craft prices are not reused across snapshots.
  return {quote:c=>quoteNamed(c,ctx),base:c=>quoteRare({kind:'rare',...c},ctx),baseLevels:name=>baseFeedLevels(ctx,name),key:['Currency','BaseType'].map(k=>ctx.snapshots.get(k)?.id??'none').join('+'),now:ctx.now,inconsistent_categories:ctx.inconsistent_categories,platform:ctx.platform,league:ctx.league,close:()=>{try{ctx.db.close?.();}catch{}}};
 }catch{return null;}
}

// Adds craft_estimate to rows of a poe-quote-requests/1 document that carry a rare acquisition.
// Pure: returns a new document; bounded by `limit` rows (the rest get craft_estimate:{status:'omitted'}).
export function attachCraftEstimates(doc,{episodes=40,seed=1,policy=null,max_steps=50,prices=null,limit=8}={}){
 let n=0;
 const requests=(doc?.requests??[]).map(r=>{
  if(r.kind!=='rare'&&!r.acquisition)return r;
  if(!r.acquisition?.craftsim_scenario)return {...r,craft_estimate:{schema:SCHEMA,status:'not_estimable',reason:'no_craftsim_scenario'}};
  if(n>=limit)return {...r,craft_estimate:{schema:SCHEMA,status:'omitted',reason:'estimate_limit'}};
  n++;
  try{return {...r,craft_estimate:craftEstimate(r.acquisition,{episodes,seed,policy,max_steps,prices})};}
  catch(e){return {...r,craft_estimate:{schema:SCHEMA,status:'not_estimable',reason:'error: '+e.message}};}
 });
 return {...doc,requests,craft_estimate_note:'craft_estimate is a craft-lab-v2 model estimate (cost class estimated/unknown); it never prices the delivered item. A dated quote of the exact variant is still required.'};
}

// Essence routes for a rare: for each target natural affix type, the highest-level essence whose guaranteed mod on
// this item class at this item level meets the target tier (essence-only mods through their essence-equivalent tier;
// a forced mod below the target tier blocks that type for the whole route). Types are taken hardest first: lowest
// share of acceptable tiers in the pool of a fresh item. Only data lookups; success and spend come from the simulation.
export function essencePolicies(acquisition,{limit=2}={}){
 const cat=catalog(),base=acquisition?.operations?.find(o=>o.op==='base'),ilvl=acquisition?.craftsim_scenario?.item?.item_level??100;
 if(!base||limit<=0)return [];
 const entries=(acquisition.craftsim_scenario?.target?.all??[]).flatMap(t=>t.min_tier??[]).filter(t=>t.type);
 const want=new Map();for(const t of entries)want.set(t.type,Math.min(want.get(t.type)??99,t.tier));
 let item=null,tags=null,share=()=>1;
 try{const sc=resolvedScenario(acquisition,cat);item=createSession(cat,{item:sc.item,seed:1}).item;tags=itemTags(cat,item);
  const p=pool(cat,item,{ignore_capacity:true});const tot=p.total_weight||1;
  share=type=>p.rows.filter(r=>{const m=cat.mods.get(r.id);if(m?.type!==type)return false;const t=tierInfo(cat,item,m,tags,100).tier;return t!==null&&t<=want.get(type);}).reduce((s,r)=>s+r.weight,0)/tot;}
 catch{item=null;}
 const tierOk=(mod,type)=>{if(!item)return true;const t=tierInfo(cat,item,mod,tags,100).tier??essenceEquivalentTier(cat,item,mod,tags);return t!==null&&t<=want.get(type);};
 const order=[...want.keys()].map(type=>({type,share:share(type)})).sort((x,y)=>x.share-y.share||(x.type<y.type?-1:1));
 const out=[];
 for(const {type,share:sh} of order){
  const rows=[...cat.essences.values()].filter(e=>{const mod=cat.mods.get(e.mods?.[base.item_class]);return mod?.type===type&&(e.item_level_restriction==null||ilvl<=e.item_level_restriction||e.level>=6)&&tierOk(mod,type);})
   .sort((a,b)=>b.level-a.level||(a.name<b.name?-1:1));
  const e=rows[0];if(!e)continue;
  out.push({id:'essence:'+e.name,guarantees:type,target_share:Math.round(sh*1e6)/1e6,essence:e.name,essence_level:e.level,rules:[{action:{type:'essence',essence:e.name}}]});
  if(out.length>=limit)break;
 }
 return out;
}

// Fossil routes: single fossils ranked by how much their positive tag weights favour the target
// natural mods; a fossil that zeroes (blocks) a tag of any target mod is excluded. Data lookup only.
export function fossilPolicies(acquisition,{limit=1}={}){
 const cat=catalog(),natural=(acquisition?.operations??[]).filter(o=>o.op==='natural_affix').map(o=>cat.mods.get(o.mod)).filter(Boolean);
 if(!natural.length)return [];
 const scored=[...cat.fossils.values()].filter(fz=>fz.name&&!fz.forced_mods?.length&&!fz.mirrors).map(fz=>{
  const neg=new Map((fz.negative_mod_weights??[]).map(w=>[w.tag,w.weight])),pos=new Map((fz.positive_mod_weights??[]).map(w=>[w.tag,w.weight]));
  if(natural.some(m=>m.implicit_tags.some(t=>neg.get(t)===0)))return null;
  const score=natural.reduce((n,m)=>n+Math.max(0,...m.implicit_tags.map(t=>pos.get(t)??0)),0);
  return score>0?{fz,score}:null;}).filter(Boolean).sort((a,b)=>b.score-a.score||(a.fz.name<b.fz.name?-1:1));
 return scored.slice(0,limit).map(({fz,score})=>({id:'fossil:'+fz.name,favours:score,fossil:fz.name,rules:[{when:{rarity:'normal'},action:'Orb of Alchemy'},{action:{type:'fossils',fossils:[fz.name]}}]}));
}

// Same scenario, same seed and episode count for every candidate route. A best route is named only
// when every candidate has a Chaos value from local exact quotes; otherwise units are not comparable.
export function compareCraftPolicies(acquisition,{episodes=40,seed=1,max_steps=50,prices=null,essences=2,fossils=1,routes={harvest_tags:1,augments:1,fossil_pairs:1},assume=null,keep_episodes=false}={}){
 // Craft-lab v2 routes: Harvest reforge/augment/(swap with assume), fossil pairs, bench finish with multimod.
 let extra={routes:[],omitted:[]};
 if(routes&&acquisition?.craftsim_scenario?.target?.all?.length){try{extra=craftRoutes(catalog(),resolvedScenario(acquisition),{...routes,assume,bench:(acquisition.operations??[]).filter(o=>o.op==='bench_craft').map(o=>o.mod)});}catch(e){extra={routes:[],omitted:[{family:'routes',status:'omitted',reason:'error: '+e.message}]};}}
 const candidates=[{id:'alch_chaos',rules:null},...essencePolicies(acquisition,{limit:essences}),...fossilPolicies(acquisition,{limit:fossils}),
  ...extra.routes.map(r=>({id:r.id,family:r.family,rules:r.policy,target:r.target??null,route_confidence:r.confidence,assumptions:r.assumptions}))];
 const rows=candidates.map(c=>{let est;try{est=craftEstimate(acquisition,{episodes,seed,max_steps,prices,policy:c.rules??'alch_chaos',target:c.target??null,keep_episodes});}catch(e){est={status:'not_estimable',reason:'error: '+e.message,cost:{class:'unknown'}};}
  return {policy:c.id,family:c.family??null,route_confidence:c.route_confidence??null,assumptions:c.assumptions??[],guarantees:c.guarantees??null,status:est.status,success_rate:est.success_rate??null,chaos:est.cost?.chaos?.chaos??null,per_success:est.cost?.per_success_with_bench??null,low_sample:est.cost?.low_sample??null,estimate:est};});
 const priced=rows.filter(r=>r.status==='estimated'&&Number.isFinite(r.chaos));
 const comparable=priced.length===rows.length&&priced.length>0;
 const best=comparable?priced.sort((a,b)=>a.chaos-b.chaos)[0].policy:null;
 return {schema:'poe-craft-policy-comparison/1',episodes,seed,max_steps,best,reason:best?null:'units_not_comparable_or_no_success',
  compared:priced.map(r=>r.policy),unresolved:rows.filter(r=>!Number.isFinite(r.chaos)).map(r=>r.policy),note:'Same scenario, seed and episodes; best requires all proposed routes to have successful, fresh, comparable estimates; not a finished-item quote',routes:rows,omitted:extra.omitted};
}
