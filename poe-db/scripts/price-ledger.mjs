import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {readBuild,pobGems} from './analysis-candidates.mjs';
import {flags,readJson} from './workspace.mjs';
import {isRareText,rareAcquisition,isMagicOrNormalText,magicAcquisition} from './design-acquisition.mjs';
import {IDENTITY_SCHEMA,identityHash,deliveredGem,requiredEquipment,requiredJewels} from './delivered-identity.mjs';
import {feasibilityOf} from './build-feasibility.mjs';
import {marketContext,chaosBudget} from './market-context.mjs';
import {MARKET_CONFIRMED,marketReferenceFor,confirmMarketReference,marketConfirmationEnabled} from './price-market-confirm.mjs';
import {withPriceContext} from './design-variants.mjs';
import {LEAGUE,DEFAULT_PLATFORM,openPriceDb,latestSnapshots} from './prices-model.mjs';
import {CRAFT_CONFIRMED,craftUpperBound,craftPricingOptions,craftPriceFor,withCraftPrices,magicCraftPrice} from './rare-craft-price.mjs';
import {flaskCraftPrice} from './flask-craft-price.mjs';
const digest=x=>createHash('sha256').update(x).digest('hex');

// Plain gems are bought at level 1 from an NPC (user statement 26.11.2026); the route is confirmed by rule,
// not by a quote, and the level is gained by play. Exceptions (awakened, exceptional/low-max-level, transfigured,
// Vaal, corrupted-looking level/quality, unknown to PoB) keep the normal quote requirement. Alternate quality is not
// visible in the parsed gem, so it is not excluded here (unverified).
const VENDOR_SOURCE='user statement 26.11.2026: NPC sells level-1 gems';
export const GEM_QUALITY_CURRENCY="Gemcutter's Prism";
export function vendorGemRoute(gem,table=pobGems()){
 const g=table.get(gem.skill_id);
 if(!g||g.tags?.awakened||g.tags?.exceptional||g.tags?.low_max_level||g.vaalGem||/Alt[A-Z]/.test(g.variantId??'')||(g.naturalMaxLevel??20)<20)return null;
 if(!(gem.level<=g.naturalMaxLevel)||!(gem.quality<=20))return null;
 return {route:'vendor_level_1',source:VENDOR_SOURCE,confirmed_by_rule:true};
}
export function kitManifest(xml,{requiredWeaponSets=[],gems=null}={}){
 const b=readBuild(xml),gemTable=gems??pobGems(),equipment=requiredEquipment(b,{requiredWeaponSets}),rows=[];
 for(const item of equipment.items){
  const identity=b.item_identities.get(item.item_id);
  rows.push({id:'item:'+item.slot,kind:'item',identity_schema:IDENTITY_SCHEMA,variant:identity.variant,quantity:1,slots:item.slots,description:item.text,identity:identity.semantic,includes:['links','implicits','anoint','operations'],...(isRareText(item.text)?{acquisition:rareAcquisition(item.text,{slot:item.slot})}:{})});
 }
 for(const [node,text] of requiredJewels(b).jewels)if(text){
  const identity=b.item_identities.get(b.jewel_item_ids.get(node));
  rows.push({id:'jewel:'+node,kind:/Cluster Jewel/i.test(text)?'cluster':'jewel',identity_schema:IDENTITY_SCHEMA,variant:identity.variant,quantity:1,description:text,identity:identity.semantic,includes:['operations'],...(isRareText(text)?{acquisition:rareAcquisition(text,{slot:'jewel:'+node})}:{})});
 }
 for(const g of b.groups.filter(g=>g.enabled&&!g.source))for(const gem of g.gems){
  const identity=deliveredGem(gem),route=vendorGemRoute(gem,gemTable);
  rows.push({id:`gem:${g.index}:${gem.index}`,kind:'gem',identity_schema:IDENTITY_SCHEMA,variant:identity.variant,quantity:1,description:`${gem.name} ${gem.level}/${gem.quality}`,identity:identity.semantic,includes:[],...(route?{acquisition:route}:{})});
  if(route&&gem.quality>0)rows.push({id:'gem-quality:'+GEM_QUALITY_CURRENCY,kind:'gem_quality',identity_schema:IDENTITY_SCHEMA,variant:identityHash({schema:IDENTITY_SCHEMA,kind:'gem_quality_currency',currency:GEM_QUALITY_CURRENCY}),quantity:gem.quality,description:`${GEM_QUALITY_CURRENCY} x${gem.quality} (gem quality, per-gem; separate requirement)`,includes:[]});
 }
 const copies=new Map();
 for(const override of b.tree_overrides??[])if(override.allocated){
  // XML intent is a purchase requirement, not proof the engine accepted the transformation.
  const identity={schema:IDENTITY_SCHEMA,kind:'tree_transformation',override:override.identity};
  rows.push({id:'tree-override:'+override.node,kind:'tree_transformation',identity_schema:IDENTITY_SCHEMA,variant:identityHash(identity),quantity:1,description:override.name??'Unknown tree override',identity,includes:['application'],acquisition:{status:'unknown',reason:'Exact transformation acquisition and effective-tree validation required'}});
 }
 for(const row of rows){const key=row.kind+':'+row.variant;if(!copies.has(key))copies.set(key,{...row,quantity:0,uses:[]});const c=copies.get(key);c.quantity+=row.quantity;c.uses.push({id:row.id,slots:row.slots??null});}
 return {schema:'poe-kit-manifest/2',identity_schema:IDENTITY_SCHEMA,xml_sha256:digest(fs.readFileSync(xml,'utf8')),components:[...copies.values()],feasibility:feasibilityOf(b,{requiredWeaponSets}),omitted:[...equipment.omitted.map(r=>({slot:r.slot,reason:r.reason})),...requiredJewels(b).omitted,...(b.tree_overrides??[]).filter(o=>!o.allocated).map(o=>({node:o.node,reason:'unallocated_tree_override'}))],required_weapon_sets:equipment.required_weapon_sets,limitations:['Alternate Item/Skill/Tree sets omitted; additional weapon sets require explicit scenario dependency','Nested Clusters acquisition omitted until reproduced','Delivered quotes include operations once; separate Gems/Jewels remain separate purchases','Tree transformation rows record XML intent, not effective validity or league availability','Identity v2 requires new recorded evidence; legacy hashes are not automatically migrated']};
}
export function importLocalQuotes(file){
 const data=typeof file==='string'?readJson(file):structuredClone(file);
 if(!['poe-local-prices/1','poe-local-prices/2'].includes(data.schema)||!Array.isArray(data.quotes)||(data.quotes.length>0&&(!data.league||!data.platform)))throw Error('Expected poe-local-prices/1 or /2 with league, platform and quotes');
 const seen=new Set();
 for(const q of data.quotes){
  // Craft estimates (rare-craft-price) are model output, never a recorded price observation.
  if(q?.cost_class==='craft_estimated')throw Error('craft_estimated is a model estimate, not a dated quote: '+q.id);
  if(!q.id||!/^[a-f0-9]{64}$/.test(q.variant??'')||!q.source||!Number.isFinite(Date.parse(q.date))||!['exact','estimated'].includes(q.cost_class)||!['chaos','divine'].includes(q.currency)||!Number.isFinite(q.low)||!Number.isFinite(q.high)||q.low<0||q.high<q.low)throw Error('Invalid dated variant quote: '+q.id);
  const key=q.id+':'+q.variant+':'+(q.quantity??1);if(seen.has(key))throw Error('Duplicate quote: '+q.id);seen.add(key);
  if(q.cost_class==='exact'&&q.low!==q.high)throw Error('Exact quote requires equal bounds');
 }
 return data;
}
const validDate=(date,now,maxAgeDays)=>Number.isFinite(Date.parse(date))&&Date.parse(date)<=now&&now-Date.parse(date)<=maxAgeDays*86400000;
// market: 'auto' (default) resolves dated poe.ninja references for components without a user quote and applies
// the market_snapshot_confirmed rule (price-market-confirm.mjs); false disables it; a function(component) returns
// a market reference (tests, offline replays). request.acquisition.market_snapshot_confirmation=false opts out.
// Market context for snapshot and craft pricing when request, CLI and quotes leave league/platform null (an unknown
// preference stays null in the request and in the ledger's league/platform). The local price database's default
// market is used, the same one marketReferences/quote-requests.json use (priceContext defaults), and only when it holds
// snapshots. User quotes still require an explicit market context. localContext: 'auto' (default) reads the local
// database; false disables the fallback; an object {league, platform} is used as is (tests, offline replays).
export function localMarketContext({open=openPriceDb}={}){
 let db=null;
 try{db=open();const n=latestSnapshots(db,{league:LEAGUE,platform:DEFAULT_PLATFORM}).size;return n?{league:LEAGUE,platform:DEFAULT_PLATFORM,source:'local_price_db_default',categories:n}:null;}
 catch{return null;}finally{try{db?.close();}catch{}}
}
function pricingContext({league,platform,localContext,wanted}){
 if(league&&platform)return {league,platform,source:'explicit'};
 if(!wanted||localContext===false)return {league,platform,source:null};
 const local=typeof localContext==='object'&&localContext?{source:'provided',...localContext}:localMarketContext();
 // A local default never overrides an explicit half of the context.
 if(!local||(league&&local.league!==league)||(platform&&local.platform!==platform))return {league,platform,source:null};
 return {league:league??local.league,platform:platform??local.platform,source:local.source};
}
function marketRefs(components,{market,league,platform,request}){
 const refs=new Map();
 if(market===false||!marketConfirmationEnabled(request)||!league||!platform||!components.length)return {enabled:false,refs};
 if(typeof market==='function')for(const c of components)refs.set(c,market(c));
 else withPriceContext(ctx=>{for(const c of components)refs.set(c,marketReferenceFor(c,ctx));},{league,platform});
 return {enabled:true,refs};
}
// craft: 'auto' (default) prices rare components without a user quote with the request's craft options and applies
// craft_upper_bound_confirmed (rare-craft-price.mjs craftUpperBound); false disables; a function(component) returns
// {price, snapshot} (tests, offline replays). request.acquisition.craft_upper_bound_confirmation=false opts out.
// Simulation runs only when the market has a Currency snapshot (memoised per acquisition content and snapshot).
const craftEnabled=request=>request?.acquisition?.craft_upper_bound_confirmation!==false;
// Rares carry their acquisition; magic/normal items (flasks) get one built on demand and are priced as a craft:
// flasks by flask-craft-price.mjs (NPC base + alteration route + Glassblower's Bauble + bench enchant), other magic
// items by magicCraftPrice.
const craftAcquisitionOf=c=>c.acquisition?.schema==='poe-rare-acquisition/1'?c.acquisition:!c.acquisition&&c.kind!=='gem'&&isMagicOrNormalText(c.description)?magicAcquisition(c.description,{slot:c.id}):null;
const magicMemo=new Map();
// Guard for implausible craft upper bounds (package M): a bound above the price of a Mirror of Kalandra (dated
// Currency line of the same market) says the craft model failed (p90 over a handful of successes of a rare route),
// not that the item costs that much. Such a row is flagged and stays unknown; nothing is clipped to the ceiling.
export const UPPER_BOUND_GUARD=Object.freeze({ceiling:'Mirror of Kalandra',fallback_chaos:1e6,provenance:'rule: a craft upper bound above the price of a Mirror of Kalandra is a model failure; fallback 1e6 chaos (assumed) when the line is missing'});
export function guardCeiling(prices){
 let q=null;try{q=prices?.quote?.({kind:'currency',name:UPPER_BOUND_GUARD.ceiling});}catch{q=null;}
 return q?.cost_class==='exact'&&Number.isFinite(q.chaos)&&q.chaos>0?{chaos:q.chaos,basis:UPPER_BOUND_GUARD.ceiling,date:q.date??null,source:q.source??null}:{chaos:UPPER_BOUND_GUARD.fallback_chaos,basis:'fallback (assumed)',date:null,source:null};
}
export function upperBoundGuard(quote,ceiling){
 const v=quote?.high;
 if(!Number.isFinite(v)||v<0)return {status:'flagged',reason:'upper_bound_not_finite',value:v??null,ceiling};
 const unit=v/(quote.quantity??1);
 return unit>ceiling.chaos?{status:'flagged',reason:'implausible_upper_bound_above_'+(ceiling.basis===UPPER_BOUND_GUARD.ceiling?'mirror_price':'fallback_ceiling'),value:v,unit_chaos:unit,ceiling}:{status:'pass',ceiling};
}
function craftPrices(components,{craft,league,platform,request}){
 const out=new Map(),options=craftPricingOptions(request);let ceiling=guardCeiling(null);
 if(craft===false||!craftEnabled(request)||!league||!platform||!components.length)return {enabled:false,out,options,ceiling};
 if(typeof craft==='function'){for(const c of components)out.set(c,craft(c));return {enabled:true,out,options,ceiling};}
 withCraftPrices(prices=>{
  if(!prices||String(prices.key).split('+').includes('none'))return;
  ceiling=guardCeiling(prices);
  const f=craftPriceFor(options,prices),g=a=>{const key=JSON.stringify([a.operations,a.craftsim_scenario?.target,options.episodes,options.seed,options.base_cost,prices.key]);if(!magicMemo.has(key)){if(magicMemo.size>256)magicMemo.clear();magicMemo.set(key,flaskCraftPrice(a,{prices,episodes:options.episodes,seed:options.seed})??magicCraftPrice(a,{prices,episodes:options.episodes,seed:options.seed,base_cost:options.base_cost}));}return magicMemo.get(key);};
  for(const c of components){const a=craftAcquisitionOf(c);let price;try{price=c.acquisition===a?f(a):g(a);}catch(e){price={status:'not_estimable',reason:'error: '+e.message};}out.set(c,{price,snapshot:prices.key,acquisition:a});}
 },{league,platform});
 return {enabled:true,out,options,ceiling};
}
export function quoteKit(manifest,data,{request=null,league=null,platform=null,budgetChaos=null,maxAgeDays=7,now=Date.now(),market='auto',craft='auto',localContext='auto'}={}){
 if(data)data=importLocalQuotes(data);
 const context=marketContext({request,league,platform,data});({league,platform}=context);
 const budgetContext=chaosBudget({request,budgetChaos});budgetChaos=budgetContext.amount;
 const isVendor=c=>c.acquisition?.route==='vendor_level_1'&&c.acquisition.confirmed_by_rule===true&&c.kind==='gem';
 const userQuote=c=>data?.quotes.find(q=>q.id===c.id&&q.variant===c.variant&&(q.quantity??1)===(c.quantity??1));
 const pricing=pricingContext({league,platform,localContext,wanted:manifest.components.length>0&&(market!==false&&marketConfirmationEnabled(request)||craft!==false&&craftEnabled(request))});
 const snapshot=marketRefs(manifest.components.filter(c=>!isVendor(c)&&!userQuote(c)),{market,league:pricing.league,platform:pricing.platform,request});
 const crafted=craftPrices(manifest.components.filter(c=>!userQuote(c)&&craftAcquisitionOf(c)&&craftAcquisitionOf(c).structural?.status!=='fail'),{craft,league:pricing.league,platform:pricing.platform,request});
 const rows=manifest.components.map(c=>{
  const orig=c;
  if(c.acquisition?.route==='vendor_level_1'&&c.acquisition.confirmed_by_rule===true&&c.kind==='gem')return {...c,quote:null,cost_class:'rule_confirmed',reasons:[]};
  const q=data?.quotes.find(q=>q.id===c.id&&q.variant===c.variant&&(q.quantity??1)===(c.quantity??1)),reasons=[];
  if(!q&&(snapshot.refs.has(c)||crafted.out.has(c))){
   // Order: market snapshot line, then craft upper bound; each keeps its own reasons when it does not confirm.
   if(snapshot.refs.has(c)){
    const ref=snapshot.refs.get(c),m=confirmMarketReference(ref,{league:pricing.league,platform:pricing.platform,quantity:c.quantity??1,now,maxAgeDays});
    if(m.status==='confirmed'&&c.acquisition?.structural?.status!=='fail')return {...c,quote:m.quote,cost_class:MARKET_CONFIRMED,reasons:[],market_reference:ref};
    c={...c,market_snapshot:{status:'not_confirmed',reasons:m.reasons,reference_reason:ref?.reason??null}};
   }
   if(crafted.out.has(orig)){
    const {price,snapshot:snap,acquisition:a}=crafted.out.get(orig)??{},u=craftUpperBound(price,{acquisition:a??c.acquisition,quantity:c.quantity??1,mode:crafted.options.mode,k:crafted.options.k,now,maxAgeDays,snapshot:snap});
    const g=u.status==='confirmed'?upperBoundGuard(u.quote,crafted.ceiling):null;
    if(g?.status==='pass')return {...c,quote:u.quote,cost_class:CRAFT_CONFIRMED,reasons:[]};
    c={...c,craft_upper_bound:g?{status:'not_confirmed',reasons:[g.reason],guard:g,flagged_quote:u.quote}:{status:'not_confirmed',reasons:u.reasons}};
   }
   reasons.push('variant_quote_missing');
  }
  else if(!q)reasons.push('variant_quote_missing');
  else{
   if(data.schema!=='poe-local-prices/2'||q.identity_schema!==IDENTITY_SCHEMA||c.identity_schema!==IDENTITY_SCHEMA)reasons.push('legacy_quote_identity_requires_new_evidence');
   if(!league||!platform)reasons.push('market_context_unconfirmed');
   if(!validDate(q.date,now,maxAgeDays))reasons.push('quote_date_outside_window');
   if(q.currency!=='chaos'){
    const fx=data.conversion;
    if(!fx||fx.from!=='divine'||fx.to!=='chaos'||fx.league!==league||fx.platform!==platform||fx.confirmed!==true||!fx.source||!Number.isFinite(fx.rate)||fx.rate<=0||!validDate(fx.date,now,maxAgeDays)||[fx.code,fx.status,data.conversion_status].includes('inconsistent_currency_conversion'))reasons.push('currency_conversion_unconfirmed');
   }
   const e=q.price_evidence;
   if(!e||e.scope!=='delivered_variant'||e.variant!==c.variant||!e.source||!validDate(e.date,now,maxAgeDays)||e.quantity!==(c.quantity??1)||e.currency!==q.currency||e.low!==q.low||e.high!==q.high||e.league!==league||e.platform!==platform)reasons.push('delivered_price_evidence_unconfirmed');
   if(q.availability?.status!=='confirmed'||!q.availability?.source||q.availability?.variant!==c.variant||q.availability?.quantity!==(c.quantity??1)||q.availability?.league!==league||q.availability?.platform!==platform||!validDate(q.availability?.date,now,maxAgeDays))reasons.push('acquisition_unconfirmed');
   if(c.includes?.some(k=>!q.includes?.includes(k)||!e?.includes?.includes(k)))reasons.push('complete_item_operations_unconfirmed');
   if(q.quantity!==(c.quantity??1))reasons.push('copy_quantity_unconfirmed');
  }
  if(c.acquisition?.structural?.status==='fail')reasons.push('item_structurally_impossible');
  return {...c,quote:q??null,cost_class:reasons.length?'unknown':q.cost_class,reasons};
 });
 const unknown=rows.filter(r=>r.cost_class==='unknown').map(r=>({id:r.id,reasons:r.reasons}));
 const total=k=>rows.filter(r=>r.cost_class===k).reduce((v,r)=>{const rate=r.quote.currency==='divine'?data.conversion.rate:1;return {low:v.low+r.quote.low*rate,high:v.high+r.quote.high*rate};},{low:0,high:0});
 const userExact=total('exact'),marketExact=total(MARKET_CONFIRMED),craftExact=total(CRAFT_CONFIRMED),exact={low:userExact.low+marketExact.low+craftExact.low,high:userExact.high+marketExact.high+craftExact.high},estimated=total('estimated'),high=exact.high+estimated.high;
 const feasibility=manifest.feasibility??{status:'unknown',reason:'manifest_feasibility_missing'};
 const status=unknown.length||!rows.length||feasibility.status!=='pass'||budgetContext.status!=='confirmed'?'unconfirmed':rows.some(r=>r.cost_class==='estimated')?'estimated':budgetChaos==null?'priced':high<=budgetChaos?'within_budget':userExact.high+marketExact.high>budgetChaos||craftExact.high===0?'over_budget':'unconfirmed';
 // A craft upper bound proves a fit, never an overrun: with it the kit is over budget only when the quoted and
 // market rows alone exceed the budget; otherwise the verdict stays unconfirmed (craft_upper_bound_exceeds_budget).
 const statusReason=status==='unconfirmed'&&!unknown.length&&rows.length&&feasibility.status==='pass'&&budgetContext.status==='confirmed'&&budgetChaos!=null&&craftExact.high>0&&high>budgetChaos?'craft_upper_bound_exceeds_budget':null;
 return {schema:'poe-kit-budget/2',identity_schema:IDENTITY_SCHEMA,status,...(statusReason?{status_reason:statusReason}:{}),budget_chaos:budgetChaos,budget_context:budgetContext,quote_transition:data?.schema==='poe-local-prices/1'?{status:'new_evidence_required',from:data.schema,to:'poe-local-prices/2',identity_schema:IDENTITY_SCHEMA}:null,exact_chaos:exact,exact_breakdown:{user_quote:userExact,[MARKET_CONFIRMED]:marketExact,[CRAFT_CONFIRMED]:craftExact,note:'exact_chaos = dated user quotes + market_snapshot_confirmed rows (poe.ninja snapshot lines) + craft_upper_bound_confirmed rows (craft model upper bounds); only user_quote rows are quotes'},budget_basis:{classes:[...new Set(rows.map(r=>r.cost_class).filter(k=>['exact',MARKET_CONFIRMED,CRAFT_CONFIRMED].includes(k)))],relies_on_craft_estimates:rows.some(r=>r.cost_class===CRAFT_CONFIRMED)},craft_upper_bound_confirmation:crafted.enabled?{enabled:true,confirmed:rows.filter(r=>r.cost_class===CRAFT_CONFIRMED).length,implausible_flagged:rows.filter(r=>r.craft_upper_bound?.guard?.status==='flagged').map(r=>({id:r.id,value:r.craft_upper_bound.guard.value,reason:r.craft_upper_bound.guard.reason})),guard:{...UPPER_BOUND_GUARD,ceiling_used:crafted.ceiling},mode:crafted.options.mode,k_status:crafted.options.mode==='craft'?'not_used':crafted.options.k.provenance,note:'Relaxed budget gate by user decision 09.12.2026: rare cost from craft-lab-v2 upper bounds, not quotes'}:{enabled:false,reason:craft===false?'disabled':!craftEnabled(request)?'request_opt_out':'market_context_or_rare_components_missing'},market_snapshot_confirmation:snapshot.enabled?{enabled:true,confirmed:rows.filter(r=>r.cost_class===MARKET_CONFIRMED).length,max_age_days:maxAgeDays}:{enabled:false,reason:market===false?'disabled':!marketConfirmationEnabled(request)?'request_opt_out':'market_context_or_components_missing'},estimated_chaos:estimated,known_high_chaos:high,unknown,components:rows,feasibility,league,platform,pricing_context:{league:pricing.league,platform:pricing.platform,source:pricing.source,note:'Market used for snapshot and craft pricing; league/platform above stay the explicit context (null = unknown preference). User quotes require the explicit context.'},xml_sha256:manifest.xml_sha256,omitted:manifest.omitted??[],limitations:manifest.limitations};
}
export async function ledgerCommand(args){
 const {positional,options}=flags(args,['xml','quotes','league','platform','budget-chaos','alternatives','out','request','plans'],[]);
 if(!options.xml)throw Error('price ledger --xml file [--quotes dated.json --league name --platform pc --budget-chaos N]');
 const request=options.request?readJson(options.request):null;
 const manifest=kitManifest(options.xml,{requiredWeaponSets:request?.acquisition?.required_weapon_sets??[]});
 if(positional[0]==='manifest')return manifest;
 const budget=options['budget-chaos']==null?null:Number(options['budget-chaos']);
 if(budget!=null&&(!Number.isFinite(budget)||budget<0))throw Error('Invalid chaos budget');
 if(positional[0]==='finalize'){
  const {finalizeKits}=await import('./price-finalize.mjs');
  return finalizeKits({request,plans:options.plans,xml:options.xml,alternatives:options.alternatives,quotes:options.quotes,out:options.out,league:options.league,platform:options.platform,budgetChaos:budget});
 }
 return quoteKit(manifest,options.quotes?importLocalQuotes(options.quotes):null,{request,league:options.league,platform:options.platform,budgetChaos:budget});
}
