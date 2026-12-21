// Craft-backed price estimate of a delivered rare (SYSTEM-ROADMAP item 2).
// Item estimate = base of the required item level (lowest BaseType feed level not below the simulated item level,
//     or `omitted` by request)
//   + spend per success of the best estimated route (renewal: failed attempts included; bench crafts are
//     simulated inside the route) taken at its upper bound (p90 of bootstrap spend per success)
//   + socket count/links/colours and armour/weapon quality (socket-craft-price.mjs; exact colours in the upper
//     bound only, or not at all with request.craft_pricing.colours:'any', recorded as variant_difference).
//   + eldritch implicits (Ember/Ichor tier 1-4): p90 spend of applying that currency until the exact implicit, per side,
//     summed (eldritchImplicitPrice); tier 5-6 implicits need Orb of Conflict and stay implicit_outside_route.
// Anoint, enchant, jewellery quality and anything the finish model cannot price are listed in
// excluded_operations and make the figure a lower bound for that item (never a pass).
// Results are cost_class `craft_estimated` (or unknown with a reason): never a quote, never `within_budget`,
// never certified. Kit verdicts are `estimated_within_budget` / `estimated_over_budget` / `unknown`, separate
// from the confirmed ledger. Market references are never added to a craft estimate.
// Since 09.12.2026 (user decision) the ledger may confirm a COMPLETE estimate at its upper bound as a separate class,
// craft_upper_bound_confirmed (craftUpperBound below); the estimate itself stays craft_estimated.
import {compareCraftPolicies,baseFeedLevels,craftEstimate} from './craft-estimate.mjs';
import {openPriceDb,priceContext,quoteNamed,quoteRare} from './prices-model.mjs';
import {socketCraftPrice,COLOUR_POLICIES} from './socket-craft-price.mjs';

export const SCHEMA='poe-rare-craft-price/1';
export const KIT_SCHEMA='poe-craft-budget/1';
export const CALIBRATION_SCHEMA='poe-craft-k-calibration/1';
export const MODES=Object.freeze(['craft','buy']);
export const MIN_SUCCESSES=5;
export const DEFAULT_K=Object.freeze({low:0.5,high:2,provenance:'assumed',source:'rare-craft-price default; uncalibrated assumption (market sells average rares below craft cost and near-perfect ones above it). Override with request.craft_pricing.k or a lab calibration.',date:null});
const ROUTE_SETS={alch_chaos:{essences:0,fossils:0,routes:null},basic:{essences:2,fossils:1,routes:null},full:{}};
const FRESH_MS=7*86400000;
const NEVER=['exact','quote','within_budget','certified'];
const round2=x=>Math.round(x*100)/100;
const quantile=(sorted,q)=>sorted.length?sorted[Math.min(sorted.length-1,Math.max(0,Math.ceil(sorted.length*q)-1))]:null;

// ---------- request contract ----------
// acquisition_mode: craft|buy|null (null = unknown preference: both modes are reported, nothing chosen silently).
// craft_pricing: {k:{low,high,source,date?}, base_cost:'snapshot'|'omitted', routes:'alch_chaos'|'basic'|'full', episodes, seed, max_steps}
export function craftPricingOptions(request){
 const mode=request?.acquisition_mode??null;
 if(mode!==null&&!MODES.includes(mode))throw Error('request.acquisition_mode must be craft, buy or null');
 const raw=request?.craft_pricing??null;
 if(raw!==null&&(typeof raw!=='object'||Array.isArray(raw)))throw Error('request.craft_pricing must be an object or null');
 for(const key of Object.keys(raw??{}))if(!['k','base_cost','routes','episodes','seed','max_steps','colours','escalate'].includes(key))throw Error('Unknown request.craft_pricing field '+key);
 const colours=raw?.colours??'exact';
 if(!COLOUR_POLICIES.includes(colours))throw Error('request.craft_pricing.colours must be '+COLOUR_POLICIES.join('|'));
 let k={...DEFAULT_K};
 if(raw?.k!=null){
  const {low,high,source,date=null,...rest}=raw.k;
  if(Object.keys(rest).length)throw Error('Unknown request.craft_pricing.k field '+Object.keys(rest)[0]);
  if(!Number.isFinite(low)||!Number.isFinite(high)||low<=0||high<low)throw Error('request.craft_pricing.k requires 0 < low <= high');
  if(typeof source!=='string'||!source.trim())throw Error('request.craft_pricing.k.source is required (provenance of the coefficient)');
  if(date!==null&&!Number.isFinite(Date.parse(date)))throw Error('request.craft_pricing.k.date must be an ISO date or null');
  k={low,high,provenance:'request',source,date};
 }
 const base_cost=raw?.base_cost??'snapshot';
 if(!['snapshot','omitted'].includes(base_cost))throw Error('request.craft_pricing.base_cost must be snapshot or omitted');
 const routes=raw?.routes??'basic';
 if(!Object.hasOwn(ROUTE_SETS,routes))throw Error('request.craft_pricing.routes must be '+Object.keys(ROUTE_SETS).join('|'));
 const int=(v,d,lo,hi,name)=>{if(v==null)return d;if(!Number.isInteger(v)||v<lo||v>hi)throw Error(`request.craft_pricing.${name} must be an integer ${lo}..${hi}`);return v;};
 // escalate: re-run a low_sample rare once at the craft-lab step limit (episodes = 20000 / max_steps). Opt-in: ~10x time.
 if(raw?.escalate!=null&&typeof raw.escalate!=='boolean')throw Error('request.craft_pricing.escalate must be boolean');
 return {mode,k,base_cost,routes,colours,escalate:raw?.escalate===true,episodes:int(raw?.episodes,40,1,2000,'episodes'),seed:int(raw?.seed,1,0,0xffffffff,'seed'),max_steps:int(raw?.max_steps,50,1,500,'max_steps')};
}
// The one place request options become a per-rare price function (finalize, generator rare replacement, item acquire).
// Memoised per acquisition content + options + price snapshot (the generator prices the same neighbour for several
// prototypes; one simulation is tens of seconds).
const memo=new Map();
export function craftPriceFor(o,prices,price=rareCraftPrice){
 const opts={prices,routes:o.routes,episodes:o.episodes,seed:o.seed,max_steps:o.max_steps,base_cost:o.base_cost,colours:o.colours??'exact',escalate:o.escalate===true};
 if(price!==rareCraftPrice)return acquisition=>price(acquisition,opts);
 return acquisition=>{
  const key=JSON.stringify([acquisition?.slot,acquisition?.operations,acquisition?.craftsim_scenario,opts.routes,opts.episodes,opts.seed,opts.max_steps,opts.base_cost,opts.colours,opts.escalate,prices?.key??'none']);
  if(!memo.has(key)){if(memo.size>256)memo.clear();memo.set(key,price(acquisition,opts));}
  return memo.get(key);
 };
}
// Generator rare replacement: one source of options. request.rare_replacement.craft_price:false switches it off;
// craft_price:true or any craft pricing request (craft_pricing, acquisition_mode, craft_estimates) switches it on.
export function replacementCraftOptions(request){
 const flag=request?.rare_replacement?.craft_price;
 if(flag===false)return null;
 return flag===true||craftPricingRequested(request)?craftPricingOptions(request):null;
}
// Craft pricing runs only when the request asks for it (it simulates; tens of seconds per rare).
export const craftPricingRequested=request=>request!=null&&(request.craft_pricing!=null||request.acquisition_mode!=null||!!request.craft_estimates);

// ---------- prices ----------
// Synchronous adapter over an open priceContext (same shape as craft-estimate priceAdapter()).
export function adapterFromContext(ctx){
 if(!ctx)return null;
 return {quote:c=>quoteNamed(c,ctx),base:c=>quoteRare({kind:'rare',...c},ctx),baseLevels:name=>baseFeedLevels(ctx,name),key:['Currency','BaseType'].map(k=>ctx.snapshots?.get?.(k)?.id??'none').join('+'),now:ctx.now,inconsistent_categories:ctx.inconsistent_categories,platform:ctx.platform,league:ctx.league};
}
export function withCraftPrices(fn,{platform,league}={}){
 let db=null,ctx=null;
 try{db=openPriceDb();ctx=priceContext({db,...(platform?{platform}:{}),...(league?{league}:{})});}catch{ctx=null;}
 try{return fn(adapterFromContext(ctx));}finally{try{db?.close();}catch{}}
}
const freshQuote=(q,now)=>Number.isFinite(Date.parse(q?.date))&&Date.parse(q.date)<=now&&now-Date.parse(q.date)<=FRESH_MS&&!(q.warnings??[]).some(w=>w.code==='stale_snapshot');
function basePrice(acquisition,{prices,base_cost}){
 const op=(acquisition.operations??[]).find(o=>o.op==='base');
 if(base_cost==='omitted')return {status:'omitted',reason:'base_cost_omitted_by_request',chaos:null};
 if(!op?.base)return {status:'unknown',reason:'base_unknown',chaos:null};
 // Required item level: the simulated one (max of the highest natural modifier level and the delivered item level), so
 // the priced base can roll every target modifier and matches the simulation.
 const required=Math.max(op.item_level_min??1,acquisition.craftsim_scenario?.item?.item_level??1);
 if(!prices?.base)return {status:'unknown',reason:'no_price_context',chaos:null,base:op.base,item_level_required:required};
 // A feed line below the required level cannot roll the modifiers: take the lowest plain feed level at or above it.
 let item_level=required,level_basis='feed_levels_unavailable: closest line not above the required level (unchecked)';
 if(prices.baseLevels){
  let levels=[];try{levels=prices.baseLevels(op.base)??[];}catch{levels=[];}
  if(!levels.length)return {status:'unknown',reason:'base_not_in_feed',chaos:null,base:op.base,item_level_required:required};
  const at=levels.find(l=>l>=required);
  if(at==null)return {status:'unknown',reason:'base_item_level_not_in_feed',chaos:null,base:op.base,item_level_required:required,feed_levels:levels};
  item_level=at;level_basis=at===required?'feed_line_at_required_level':'next_feed_level_above_required (lower item levels are not in the feed)';
 }
 let q;try{q=prices.base({name:op.base,base:op.base,item_level});}catch(e){return {status:'unknown',reason:'error: '+e.message,chaos:null,base:op.base,item_level_required:required};}
 const chaos=q?.base_price_chaos;
 const where={base:op.base,item_level_required:required,item_level_priced:item_level,level_basis};
 if(!Number.isFinite(chaos))return {status:'unknown',reason:'base_not_in_feed',chaos:null,...where,date:q?.date??null};
 if(!freshQuote(q,prices.now??Date.now()))return {status:'unknown',reason:'stale_base_price',chaos:null,...where,date:q.date??null,source:q.source??null};
 return {status:'estimated',chaos:round2(chaos),...where,item_level,date:q.date,source:q.source,note:'Median plain BaseType line at the lowest feed item level not below the required one'};
}

// ---------- spend per success (upper bound) ----------
function mulberry32(seed){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};}
// Bootstrap of the cost of one success: draw simulated episodes with replacement until a success,
// summing their Chaos spend (failed and censored attempts included). Deterministic for a seed.
export function spendPerSuccess(episodes,unit,{draws=2000,seed=1}={}){
 if(!Array.isArray(episodes)||!episodes.length)return null;
 const cost=episodes.map(e=>Object.entries(e.spent??{}).reduce((s,[name,n])=>{if(!n)return s;const u=unit[name];if(!Number.isFinite(u))throw Error('unit price missing: '+name);return s+n*u;},0));
 const wins=episodes.filter(e=>e.outcome==='success').length;
 if(!wins)return null;
 const r=mulberry32(seed),out=[];
 for(let d=0;d<draws;d++){let s=0;for(let guard=0;guard<1e6;guard++){const i=Math.floor(r()*episodes.length);s+=cost[i];if(episodes[i].outcome==='success')break;}out.push(s);}
 out.sort((a,b)=>a-b);
 return {method:'bootstrap: episodes drawn with replacement until a success; spend summed',draws,seed,successes:wins,episodes:episodes.length,
  renewal_mean:round2(cost.reduce((a,b)=>a+b,0)/wins),p10:round2(quantile(out,0.1)),p50:round2(quantile(out,0.5)),p90:round2(quantile(out,0.9))};
}

// ---------- one rare ----------
const NOT_ESTIMABLE=[[/^influenced_base/,'influence'],[/^flag:Fractured|^fractured_/,'fracture'],[/^flag:Corrupted/,'corrupted'],[/^flag:Synthesised|^synthesised/,'synthesised'],[/^flag:Mirrored/,'mirrored'],[/^implicit_source_unverified/,'implicit_source_unverified']];
const classify=reason=>NOT_ESTIMABLE.find(([re])=>re.test(reason))?.[1]??reason;
// Socket count/links/colours and armour/weapon quality (socket-craft-price.mjs). null when the item needs neither.
function finishPrice(acquisition,{prices,seed,colours='exact'}){
 const ops=acquisition.operations??[],s=ops.find(o=>o.op==='sockets'),q=ops.find(o=>o.op==='quality'&&o.value>0),b=ops.find(o=>o.op==='base');
 if(!s&&!q)return null;
 const item_level=Math.max(b?.item_level_min??1,acquisition.craftsim_scenario?.item?.item_level??1);
 try{return socketCraftPrice({sockets:s?.sockets??null,base:b?.base??acquisition.base,item_level,quality:q?.value??0},{prices,seed,colours});}
 catch(e){return {status:'unknown',reason:'error: '+String(e.message).slice(0,120),complete:false,missing:[...(s?['sockets']:[]),...(q?['quality']:[])]};}
}
function excludedOperations(acquisition,finish=null){
 const out=[],missing=new Set(finish?.missing??['sockets','quality']);
 const why=op=>finish?.components?.filter(c=>(op==='quality')===(c.component==='quality')&&!['estimated','not_required'].includes(c.status)).map(c=>c.component+': '+(c.reason??c.status)).join('; ')||finish?.reason;
 for(const o of acquisition.operations??[]){
  if(o.op==='sockets'&&missing.has('sockets'))out.push({op:'sockets',detail:o.sockets+' ('+o.links+'L)',reason:finish?'socket model: '+why('sockets'):'socket/link/colour cost not modelled'});
  else if(o.op==='quality'&&o.value>0&&missing.has('quality'))out.push({op:'quality',detail:o.value,reason:finish?'quality model: '+why('quality'):'quality cost not modelled'});
  else if(o.op==='anoint'||o.op==='enchant')out.push({op:o.op,detail:o.text,reason:o.op+' cost not modelled'});
 }
 return out;
}
// Eldritch implicits as their own route: each side is rerolled alone by its currency (rule eldritch.implicits), so the
// cost is the spend of repeating the Ember (exarch) or Ichor (eater) of the implicit's tier on the base until that exact
// implicit appears. Implicit id suffix = currency tier (Lesser..Exceptional = 1..4); 5-6 only through Orb of Conflict.
// Sides are independent of the explicit craft and of each other: totals are sums (p90s summed: conservative bound).
export const ELDRITCH_CURRENCY_TIERS=Object.freeze(['Lesser','Greater','Grand','Exceptional']);
export function eldritchImplicitPrice(acquisition,{prices=null,episodes=40,seed=1,max_steps=50,estimate=craftEstimate}={}){
 const ops=(acquisition?.operations??[]).filter(o=>o.op==='implicit'&&o.source!=='base');
 const sides=[],reasons=[];
 for(const o of ops){
  const side=o.source==='eldritch_exarch'?'exarch':o.source==='eldritch_eater'?'eater':null;
  const tier=Number(String(o.mod).match(/EldritchImplicit([0-9])$/)?.[1]);
  if(!side){reasons.push('implicit_source_not_eldritch:'+o.source+':'+o.mod);continue;}
  if(!(tier>=1&&tier<=4)){reasons.push('eldritch_tier_needs_conflict:'+o.mod);continue;}
  const currency=ELDRITCH_CURRENCY_TIERS[tier-1]+' Eldritch '+(side==='exarch'?'Ember':'Ichor');
  let est;try{est=estimate(acquisition,{episodes,seed,max_steps,prices,policy:[{action:currency}],target:{implicits:[o.mod]},keep_episodes:true});}
  catch(e){reasons.push('eldritch_route_error:'+o.mod+': '+String(e.message).slice(0,100));continue;}
  const chaos=est?.cost?.chaos,wins=est?.simulation?.outcomes?.success??0;
  if(est?.status!=='estimated'){reasons.push('eldritch_no_success:'+o.mod);continue;}
  if(!Number.isFinite(chaos?.chaos)){reasons.push((chaos?.reason??'currency_price_unknown')+':'+currency);continue;}
  if(wins<MIN_SUCCESSES){reasons.push('eldritch_low_sample:'+o.mod);continue;}
  const unit={'Chaos Orb':1,...Object.fromEntries((chaos.basis??[]).map(b=>[b.currency,b.chaos_each]))};
  sides.push({side,mod:o.mod,tier,currency,successes:wins,episodes,spend:spendPerSuccess(est.simulation.episode_spend,unit,{seed}),price_dates:chaos.dates??[]});
 }
 const head={method:'per side: renewal/bootstrap spend of repeating the Ember/Ichor of the implicit tier until the exact implicit (craft-lab-v2 rule eldritch.implicits); sides summed',model:'craft-lab-v2',game_validated:false};
 if(!ops.length)return null;
 if(reasons.length)return {...head,status:'unknown',reason:reasons[0].replace(/:.*/,''),reasons,sides};
 const sum=k=>round2(sides.reduce((a,x)=>a+x.spend[k],0));
 return {...head,status:'estimated',sides,total:{low:sum('p10'),mean:sum('renewal_mean'),high:sum('p90')},price_dates:[...new Set(sides.flatMap(x=>x.price_dates))].sort()};
}
function routeRow(r){
 const est=r.estimate??{},sim=est.simulation??{},chaos=est.cost?.chaos??null;
 return {policy:r.policy,family:r.family??null,status:r.status,successes:sim.outcomes?.success??null,episodes:est.episodes??null,success_rate:r.success_rate,low_sample:r.low_sample,
  chaos_reason:chaos&&!Number.isFinite(chaos.chaos)?chaos.reason:null,missing:chaos?.missing??[],per_success_units:est.cost?.per_success_with_bench??null};
}
// rareCraftPrice(acquisition,{prices,routes,episodes,seed,max_steps,base_cost,compare})
// prices: adapter (craft-estimate priceAdapter() or adapterFromContext()); null keeps Chaos unknown.
export function rareCraftPrice(acquisition,{prices=null,routes='basic',episodes=40,seed=1,max_steps=50,base_cost='snapshot',colours='exact',compare=compareCraftPolicies,escalate=false}={}){
 // Escalation (opt-in): a low_sample result (some route succeeded, none 5 times) is re-run once at the craft-lab step
 // limit. Measured on wave-2 rares 09.12.2026: 8 of 13 low_sample rows became complete at 400x50.
 const limit=Math.floor(20000/max_steps);
 if(escalate&&episodes<limit){
  const first=rareCraftPrice(acquisition,{prices,routes,episodes,seed,max_steps,base_cost,colours,compare});
  if(first.reason!=='low_sample')return first;
  const again=rareCraftPrice(acquisition,{prices,routes,episodes:limit,seed,max_steps,base_cost,colours,compare});
  return {...again,escalation:{from_episodes:episodes,to_episodes:limit,first_reason:first.reason}};
 }
 const head={schema:SCHEMA,slot:acquisition?.slot??null,base:acquisition?.base??null,model:'craft-lab-v2',game_validated:false,options:{routes,episodes,seed,max_steps,base_cost,colours},never:NEVER};
 const out=(status,reason,extra={})=>({...head,status,cost_class:status==='estimated'?'craft_estimated':'unknown',reason,...extra});
 if(acquisition?.schema!=='poe-rare-acquisition/1')return out('not_estimable','no_rare_acquisition');
 if(acquisition.structural?.status==='fail')return out('not_estimable','item_structurally_impossible',{reasons:acquisition.structural.failures??[]});
 if(!acquisition.complete)return out('not_estimable',[...new Set((acquisition.reasons??[]).map(classify))].join(',')||'acquisition_incomplete',{reasons:acquisition.reasons??[]});
 if(!acquisition.craftsim_scenario?.target?.all?.length)return out('not_estimable','no_tiered_natural_target');
 if(!Object.hasOwn(ROUTE_SETS,routes))throw Error('routes must be '+Object.keys(ROUTE_SETS).join('|'));
 // Eldritch implicits first (cheap): any side outside the Ember/Ichor route keeps the rare implicit_outside_route.
 const eldritch=eldritchImplicitPrice(acquisition,{prices,episodes,seed,max_steps});
 if(eldritch&&eldritch.status!=='estimated')return out('not_estimable','implicit_outside_route',{reasons:eldritch.reasons,eldritch_component:eldritch});
 const finish=finishPrice(acquisition,{prices,seed,colours});
 const excluded=excludedOperations(acquisition,finish),base=basePrice(acquisition,{prices,base_cost});
 const cmp=compare(acquisition,{episodes,seed,max_steps,prices,keep_episodes:true,...ROUTE_SETS[routes]});
 const rows=(cmp.routes??[]).map(routeRow),candidates=[];
 for(const r of cmp.routes??[]){
  const est=r.estimate,chaos=est?.cost?.chaos;
  if(r.status!=='estimated'||!Number.isFinite(chaos?.chaos)||(est.simulation?.outcomes?.success??0)<MIN_SUCCESSES)continue;
  const unit={'Chaos Orb':1,...Object.fromEntries((chaos.basis??[]).map(b=>[b.currency,b.chaos_each]))};
  const spend=spendPerSuccess(est.simulation.episode_spend,unit,{seed});
  if(spend)candidates.push({policy:r.policy,family:r.family??null,spend,price_dates:chaos.dates??[]});
 }
 const common={base_component:base,finish_component:finish,...(eldritch?{eldritch_component:eldritch}:{}),excluded_operations:excluded,routes:rows,omitted_routes:cmp.omitted??[],
  coverage:{bench:'simulated inside the route',implicits:eldritch?'base implicits + eldritch implicits (Ember/Ichor route, p90 per side summed)':'base implicits only',sockets_quality:finish?(finish.complete?'modelled (socket-craft-price; colours in the upper bound only)':'partly modelled: '+(finish.missing??[]).join(',')):'none required',
   sockets_quality_anoint_enchant:excluded.length?'excluded (lower bound): '+excluded.map(e=>e.op).join(','):'none excluded'}};
 if(!candidates.length){
  const reasons=new Set();
  for(const r of rows){
   if(r.status!=='estimated'){reasons.add(r.status==='unknown'?'no_success_in_episodes':'route_not_estimable');continue;}
   if(r.chaos_reason)reasons.add(r.chaos_reason);
   if(r.successes<MIN_SUCCESSES)reasons.add('low_sample');
  }
  // Primary blocker: prices when some route has enough successes, else the sample.
  const enough=rows.find(r=>r.status==='estimated'&&r.successes>=MIN_SUCCESSES&&r.chaos_reason);
  // A route that could not run (error, unresolved base) is not a zero-success simulation.
  const reason=enough?enough.chaos_reason:rows.some(r=>r.status==='estimated')?'low_sample':rows.some(r=>r.status==='unknown')?'no_success_in_episodes':rows.length?'route_not_estimable':'no_route';
  return out('unknown',reason,{reasons:[...reasons],...common});
 }
 candidates.sort((a,b)=>a.spend.p90-b.spend.p90||(a.policy<b.policy?-1:1));
 const best=candidates[0],baseChaos=base.status==='estimated'?base.chaos:0;
 const missing=[...(base.status==='unknown'?['base']:[]),...excluded.map(e=>e.op)];
 // Finish (sockets/links/colours/quality): known components are added; colours enter the upper side only.
 const fin=finish?.total??{low:0,mean:0,high:0},eld=eldritch?.total??{low:0,mean:0,high:0};
 const total={low:round2(best.spend.p10+baseChaos+fin.low+eld.low),mean:round2(best.spend.renewal_mean+baseChaos+fin.mean+eld.mean),high:round2(best.spend.p90+baseChaos+fin.high+eld.high),
  ...(eldritch?{eldritch_included:eldritch.total}:{}),
  budget_value:'high (p90)',base_included:base.status==='estimated',base_omitted_by_request:base.status==='omitted',finish_included:finish?{low:fin.low,mean:fin.mean,high:fin.high,complete:!!finish.complete}:null,
  complete:missing.length===0,lower_bound_only_for:missing,variant_difference:finish?.variant_difference??[]};
 return out('estimated',null,{best_route:best.policy,best_family:best.family,route_selection:'lowest p90 among routes with >= '+MIN_SUCCESSES+' successes and fresh Currency prices; an unresolved route can only lower the true cost',
  spend_per_success:best.spend,price_dates:[...new Set([...best.price_dates,...(eldritch?.price_dates??[])])].sort(),total,...common});
}

// Interval per acquisition mode; buy = craft x k with k from the request or the assumed default.
export function modeIntervals(price,k=DEFAULT_K){
 if(price?.status!=='estimated')return null;
 const {low,high}=price.total;
 return {craft:{low,high,k:1},buy:{low:round2(Math.min(low,k.low*low)),high:round2(k.high*high),k:{low:k.low,high:k.high,provenance:k.provenance,source:k.source,date:k.date??null}}};
}

// ---------- quote-request rows ----------
const cache=new Map();
const cacheKey=(r,o,prices)=>[r.id,r.variant,o.routes,o.episodes,o.seed,o.max_steps,o.base_cost,o.colours??'exact',o.escalate===true,prices?.key??'none'].join('|');
export const clearCraftPriceCache=()=>{cache.clear();memo.clear();};
// Attaches craft_price (+ mode intervals) to rare rows of a poe-quote-requests document. Cached per
// id+variant+options+snapshot, so repeated persist() calls do not re-simulate. At most `limit` new rows.
export function priceCraftRequests(doc,{options,prices=null,limit=12,price=rareCraftPrice}={}){
 const o=options??craftPricingOptions(null);let n=0;
 const requests=(doc?.requests??[]).map(r=>{
  if(r.acquisition?.schema!=='poe-rare-acquisition/1')return r;
  const key=cacheKey(r,o,prices);
  if(!cache.has(key)){
   if(n>=limit)return {...r,craft_price:{schema:SCHEMA,status:'omitted',cost_class:'unknown',reason:'estimate_limit'}};
   n++;
   let p;try{p=craftPriceFor(o,prices,price)(r.acquisition);}
   catch(e){p={schema:SCHEMA,status:'not_estimable',cost_class:'unknown',reason:'error: '+e.message};}
   cache.set(key,p);
  }
  const p=cache.get(key);
  return {...r,craft_price:{...p,modes:modeIntervals(p,o.k)}};
 });
 return {...doc,requests,craft_pricing:{mode:o.mode,k:o.k,options:{routes:o.routes,episodes:o.episodes,seed:o.seed,max_steps:o.max_steps,base_cost:o.base_cost,colours:o.colours??'exact',escalate:o.escalate===true},
  note:'craft_price is a craft-lab-v2 model estimate (cost_class craft_estimated). It is not a quote, never confirms within_budget and is never added to market_reference.'}};
}

// ---------- kit verdict ----------
// ledger: poe-kit-budget/2 (confirmed quotes); requests: rows with craft_price. Unknown is never zero:
// within needs every component priced (ledger quote or complete craft estimate); over needs the lower
// sum alone to exceed the budget.
export function craftBudget({ledger,requests=[],budgetChaos=null,mode=null,k=DEFAULT_K}={}){
 const head={schema:KIT_SCHEMA,budget_chaos:budgetChaos,mode,k,never:NEVER,note:'Estimated verdict from craft-lab-v2 estimates plus confirmed ledger quotes; separate from confirmed within_budget; market references excluded.'};
 if(!ledger)return {...head,status:'unknown',verdict:null,reason:'ledger_missing'};
 if(budgetChaos==null||!Number.isFinite(budgetChaos))return {...head,status:'unknown',verdict:null,reason:'budget_unknown'};
 const quoted={low:(ledger.exact_chaos?.low??0)+(ledger.estimated_chaos?.low??0),high:(ledger.exact_chaos?.high??0)+(ledger.estimated_chaos?.high??0)};
 const priced=[],unpriced=[],lowerOnly=[];
 for(const u of ledger.unknown??[]){
  const c=(ledger.components??[]).find(x=>x.id===u.id);
  const row=requests.find(r=>r.id===u.id&&(c?.variant==null||r.variant===c.variant));
  const p=row?.craft_price;
  if(p?.status==='estimated'&&p.modes){priced.push({id:u.id,modes:p.modes,complete:p.total.complete,best_route:p.best_route});if(!p.total.complete)lowerOnly.push({id:u.id,missing:p.total.lower_bound_only_for});}
  else unpriced.push({id:u.id,reason:p?.reason??(row?.acquisition?'craft_price_missing':'no_craft_route_for_kind'),ledger_reasons:u.reasons});
 }
 const feasible=ledger.feasibility?.status==='pass';
 const verdicts={};
 for(const m of MODES){
  const low=round2(quoted.low+priced.reduce((s,p)=>s+p.modes[m].low,0)),high=round2(quoted.high+priced.reduce((s,p)=>s+p.modes[m].high,0));
  const complete=!unpriced.length&&!lowerOnly.length;
  let verdict='unknown',reason=null;
  if(low>budgetChaos)verdict='estimated_over_budget';
  else if(complete&&feasible&&high<=budgetChaos)verdict='estimated_within_budget';
  else reason=!feasible?'feasibility_not_pass':unpriced.length?'unpriced_components':lowerOnly.length?'lower_bound_only_components':'interval_straddles_budget';
  verdicts[m]={verdict,reason,low,high,k:m==='buy'?{low:k.low,high:k.high,provenance:k.provenance}:1};
 }
 let verdict=null,basis=null,reason=null;
 if(mode){verdict=verdicts[mode].verdict==='unknown'?null:verdicts[mode].verdict;basis='request.acquisition_mode';reason=verdict?null:verdicts[mode].reason;}
 else if(verdicts.craft.verdict===verdicts.buy.verdict&&verdicts.craft.verdict!=='unknown'){verdict=verdicts.craft.verdict;basis='mode_invariant';}
 else reason=verdicts.craft.verdict==='unknown'&&verdicts.buy.verdict==='unknown'?verdicts.craft.reason:'acquisition_mode_unknown';
 return {...head,status:verdict??'unknown',verdict,basis,reason,by_mode:verdicts,ledger_quoted_chaos:quoted,craft_priced:priced.map(p=>({id:p.id,best_route:p.best_route,complete:p.complete,craft:p.modes.craft,buy:p.modes.buy})),unpriced,lower_bound_only:lowerOnly,
  counts:{components:(ledger.components??[]).length,ledger_unknown:(ledger.unknown??[]).length,craft_priced:priced.length,unpriced:unpriced.length}};
}

// ---------- k calibration ----------
// observations: [{id, variant, slot, target_tiers, bench, craft_chaos:{low,high}|number, quote:{low,high,currency:'chaos',date,source}}]
// Same delivered variant priced both ways; k = quote / craft per class (slot, number of target tiers, bench).
export function calibrateK(observations,{now=Date.now(),maxAgeDays=7}={}){
 if(!Array.isArray(observations))throw Error('observations must be an array');
 const rejected=[],groups=new Map();
 for(const [i,o] of observations.entries()){
  const craft=typeof o?.craft_chaos==='number'?o.craft_chaos:o?.craft_chaos?.high;
  const q=o?.quote,reasons=[];
  if(!o?.id||!/^[a-f0-9]{64}$/.test(o?.variant??''))reasons.push('variant_identity_missing');
  if(!o?.slot||!Number.isInteger(o?.target_tiers)||typeof o?.bench!=='boolean')reasons.push('class_fields_missing');
  if(!Number.isFinite(craft)||craft<=0)reasons.push('craft_estimate_missing');
  if(q?.currency!=='chaos'||!Number.isFinite(q?.low)||!Number.isFinite(q?.high)||q.low<0||q.high<q.low)reasons.push('quote_not_chaos_interval');
  if(!q?.source||!Number.isFinite(Date.parse(q?.date))||Date.parse(q.date)>now||now-Date.parse(q.date)>maxAgeDays*86400000)reasons.push('quote_undated_or_outside_window');
  if(reasons.length){rejected.push({index:i,id:o?.id??null,reasons});continue;}
  const cls=o.slot+'|tiers:'+o.target_tiers+'|bench:'+o.bench;
  if(!groups.has(cls))groups.set(cls,{class:{slot:o.slot,target_tiers:o.target_tiers,bench:o.bench},rows:[]});
  groups.get(cls).rows.push({id:o.id,variant:o.variant,k_low:q.low/craft,k_high:q.high/craft,date:q.date,source:q.source});
 }
 const classes=[...groups.values()].map(g=>{const lows=g.rows.map(r=>r.k_low).sort((a,b)=>a-b),highs=g.rows.map(r=>r.k_high).sort((a,b)=>a-b);
  return {...g.class,n:g.rows.length,k_low:round2(lows[0]),k_high:round2(highs.at(-1)),k_median:round2(quantile([...lows,...highs].sort((a,b)=>a-b),0.5)),low_sample:g.rows.length<3,
   dates:[...new Set(g.rows.map(r=>r.date))].sort(),sources:[...new Set(g.rows.map(r=>r.source))],rows:g.rows.map(r=>({...r,k_low:round2(r.k_low),k_high:round2(r.k_high)}))};}).sort((a,b)=>(a.slot+a.target_tiers+a.bench<b.slot+b.target_tiers+b.bench?-1:1));
 const result={schema:CALIBRATION_SCHEMA,observations:observations.length,accepted:observations.length-rejected.length,rejected,classes,
  provenance:classes.length?'calibrated_from_dated_quotes':'assumed',note:'k = dated user quote / craft estimate (p90) of the same delivered variant. A class with fewer than 3 rows is low_sample; without rows k stays assumed.'};
 // Compact lab record (lab add-compatible fields: type/title/status/verification/tags/statement/evidence).
 result.lab_record={type:'experiment',title:'Craft-to-market coefficient k calibration',status:'done',verification:'hypothesis',tags:['craft-pricing','k-calibration'],
  statement:`k ranges per class from ${result.accepted} dated quote(s) of delivered variants; ${rejected.length} rejected.`,
  evidence:[{kind:'note',summary:`${classes.length} class(es): `+classes.map(c=>`${c.slot}/T${c.target_tiers}/bench:${c.bench} k ${c.k_low}-${c.k_high} (n=${c.n})`).join('; ').slice(0,1800),data:{schema:CALIBRATION_SCHEMA,classes:classes.map(({rows,...c})=>c)}}]};
 return result;
}

// CLI entry (wired by agent.mjs): price craft-calibrate --file observations.json
export const calibrateHelp={'price craft-calibrate --file observations.json':'k = dated user quote / craft estimate (p90) of the same delivered variant, per class (slot, target tiers, bench); prints ranges and a lab record (lab add) without writing it'};
export async function calibrateCommand(args){
 const {flags,readJson}=await import('./workspace.mjs');
 const {options}=flags(args,['file'],[]);
 if(!options.file)throw Error(Object.keys(calibrateHelp)[0]);
 const data=readJson(options.file);
 return calibrateK(Array.isArray(data)?data:data.observations);
}

// ---------- craft upper bound as confirmed cost (user decision 09.12.2026) ----------
// A complete craft estimate (every component estimated, base included, fresh prices, structure pass) confirms the
// rare's cost at its upper bound: craft p90 (mode craft), k_high x craft p90 (mode buy) or the larger of the two when
// the acquisition mode is unknown. It is a separate class: model output, not a quote, with k provenance visible.
export const CRAFT_CONFIRMED='craft_upper_bound_confirmed';
export const CRAFT_CONFIRMED_SOURCE='user decision 09.12.2026: rare cost is confirmed by the upper bound of the craft estimate';
const within=(date,now,days)=>Number.isFinite(Date.parse(date))&&Date.parse(date)<=now&&now-Date.parse(date)<=days*86400000;
export function craftUpperBound(p,{acquisition=null,quantity=1,mode=null,k=DEFAULT_K,now=Date.now(),maxAgeDays=7,snapshot=null}={}){
 const reasons=[];
 if(acquisition&&acquisition.structural?.status!=='pass')reasons.push('craft_structure_'+(acquisition.structural?.status??'unknown'));
 if(p?.status!=='estimated')reasons.push('craft_'+(p?.reason??p?.status??'price_missing'));
 else{
  if(!p.total?.complete)reasons.push('craft_lower_bound_only:'+(p.total?.lower_bound_only_for??[]).join('+'));
  if(!p.total?.base_included)reasons.push('craft_base_not_included');
  if(p.finish_component&&!p.finish_component.complete)reasons.push('craft_finish_incomplete');
  const dates=[...(p.price_dates??[]),...(p.total?.base_included?[p.base_component?.date]:[])];
  if(dates.some(d=>!within(d,now,maxAgeDays)))reasons.push('craft_prices_outside_window');else if(!dates.length&&!reasons.length)reasons.push('craft_prices_undated');
 }
 if(!Number.isInteger(quantity)||quantity<1)reasons.push('copy_quantity_unconfirmed');
 if(reasons.length)return {status:'not_confirmed',reasons};
 const m=modeIntervals(p,k),bound=mode==='craft'?m.craft.high:mode==='buy'?m.buy.high:Math.max(m.craft.high,m.buy.high);
 const total=round2(bound*quantity),dates=[...(p.price_dates??[]),p.base_component?.date].filter(Boolean).sort();
 return {status:'confirmed',reasons:[],quote:{cost_class:CRAFT_CONFIRMED,user_quote:false,decision:CRAFT_CONFIRMED_SOURCE,currency:'chaos',quantity,low:total,high:total,
  upper_bound:mode==='craft'?'craft p90':mode==='buy'?'k_high x craft p90':'max(craft p90, k_high x craft p90): acquisition_mode unknown',mode,
  k_status:mode==='craft'?'not_used':k.provenance,k:{low:k.low,high:k.high,provenance:k.provenance,source:k.source??null,date:k.date??null},
  craft:{low:p.total.low,mean:p.total.mean,high:p.total.high},best_route:p.best_route,model:'craft-lab-v2',game_validated:false,
  source:'craft-lab-v2 estimate on poe.ninja snapshot '+(snapshot??'unknown'),snapshot,date:dates.at(-1)??null,price_dates:dates,base:{source:p.base_component?.source??null,date:p.base_component?.date??null},
  omitted:['market listing of the finished rare','k calibration'+(k.provenance==='assumed'?' (k assumed)':'')]}};
}

// ---------- magic / normal items (flasks) as a craft (coordinator 09.12.2026, same user decision) ----------
// Base (BaseType feed; a vendor price is not recorded anywhere, so a base absent from the feed stays unknown)
// + p90 spend of Transmutation then Alteration spam until every natural target type/tier holds (bench crafts are
// simulated inside the route). Alteration-only is an upper bound of alt/aug/regal play. Enchant (Instilling Orb)
// and flask quality (Glassblower's Bauble) are not in craft-lab rules: they are excluded and make it a lower bound.
export const MAGIC_POLICY=Object.freeze([{when:{rarity:'normal'},action:'Orb of Transmutation'},{action:'Orb of Alteration'}]);
// Alteration spam needs far more steps than a rare route: max_steps defaults to the craft-lab total-step limit per episode.
export function magicCraftPrice(acquisition,{prices=null,episodes=40,seed=1,max_steps=Math.min(500,Math.floor(20000/episodes)),base_cost='snapshot',estimate=craftEstimate}={}){
 const head={schema:SCHEMA,slot:acquisition?.slot??null,base:acquisition?.base??null,model:'craft-lab-v2',route_family:'transmute_alteration',game_validated:false,options:{episodes,seed,max_steps,base_cost},never:NEVER};
 const out=(status,reason,extra={})=>({...head,status,cost_class:status==='estimated'?'craft_estimated':'unknown',reason,...extra});
 if(acquisition?.schema!=='poe-rare-acquisition/1')return out('not_estimable','no_acquisition');
 if(acquisition.structural?.status==='fail')return out('not_estimable','item_structurally_impossible',{reasons:acquisition.structural.failures??[]});
 if(!acquisition.complete)return out('not_estimable',[...new Set((acquisition.reasons??[]).map(classify))].join(',')||'acquisition_incomplete',{reasons:acquisition.reasons??[]});
 const ops=acquisition.operations??[];
 const eldritch=ops.filter(o=>o.op==='implicit'&&o.source!=='base');
 if(eldritch.length)return out('not_estimable','implicit_outside_route',{reasons:eldritch.map(o=>'implicit:'+o.source+':'+o.mod)});
 const excluded=[...ops.filter(o=>o.op==='enchant'||o.op==='anoint').map(o=>({op:o.op,detail:o.text,reason:'flask enchant (Instilling Orb) is not in craft-lab rules'})),
  ...ops.filter(o=>o.op==='quality'&&o.value>0).map(o=>({op:'quality',detail:o.value,reason:"flask quality (Glassblower's Bauble) is not in craft-lab rules"}))];
 const base=basePrice(acquisition,{prices,base_cost});
 const targets=acquisition.craftsim_scenario?.target?.all?.length>0,bench=ops.some(o=>o.op==='bench_craft');
 let spend={p10:0,renewal_mean:0,p90:0},dates=[],route='none (normal base)';
 if(targets||bench){
  if(!targets)return out('not_estimable','bench_without_natural_target');
  const est=estimate(acquisition,{episodes,seed,max_steps,prices,policy:[...MAGIC_POLICY],keep_episodes:true});
  const chaos=est?.cost?.chaos,wins=est?.simulation?.outcomes?.success??0;
  if(est?.status!=='estimated')return out('unknown',est?.reason??est?.cost?.reason??'no_success_in_episodes',{base_component:base,excluded_operations:excluded});
  if(!Number.isFinite(chaos?.chaos))return out('unknown',chaos?.reason??'currency_price_unknown',{base_component:base,excluded_operations:excluded,missing:chaos?.missing??[]});
  if(wins<MIN_SUCCESSES)return out('unknown','low_sample',{successes:wins,base_component:base,excluded_operations:excluded});
  const unit={'Chaos Orb':1,...Object.fromEntries((chaos.basis??[]).map(b=>[b.currency,b.chaos_each]))};
  spend=spendPerSuccess(est.simulation.episode_spend,unit,{seed});dates=chaos.dates??[];route='transmute_alteration';
 }
 const baseChaos=base.status==='estimated'?base.chaos:0,missing=[...(base.status==='unknown'?['base']:[]),...excluded.map(e=>e.op)];
 return out('estimated',null,{best_route:route,spend_per_success:spend,price_dates:dates,base_component:base,excluded_operations:excluded,
  total:{low:round2(spend.p10+baseChaos),mean:round2(spend.renewal_mean+baseChaos),high:round2(spend.p90+baseChaos),budget_value:'high (p90)',base_included:base.status==='estimated',base_omitted_by_request:base.status==='omitted',complete:missing.length===0,lower_bound_only_for:missing}});
}
