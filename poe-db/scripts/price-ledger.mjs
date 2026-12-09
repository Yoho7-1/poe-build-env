import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {readBuild,pobGems} from './analysis-candidates.mjs';
import {flags,readJson} from './workspace.mjs';
import {isRareText,rareAcquisition} from './design-acquisition.mjs';
import {IDENTITY_SCHEMA,identityHash,deliveredGem,requiredEquipment,requiredJewels} from './delivered-identity.mjs';
import {feasibilityOf} from './build-feasibility.mjs';
import {marketContext,chaosBudget} from './market-context.mjs';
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
export function quoteKit(manifest,data,{request=null,league=null,platform=null,budgetChaos=null,maxAgeDays=7,now=Date.now()}={}){
 if(data)data=importLocalQuotes(data);
 const context=marketContext({request,league,platform,data});({league,platform}=context);
 const budgetContext=chaosBudget({request,budgetChaos});budgetChaos=budgetContext.amount;
 const rows=manifest.components.map(c=>{
  if(c.acquisition?.route==='vendor_level_1'&&c.acquisition.confirmed_by_rule===true&&c.kind==='gem')return {...c,quote:null,cost_class:'rule_confirmed',reasons:[]};
  const q=data?.quotes.find(q=>q.id===c.id&&q.variant===c.variant&&(q.quantity??1)===(c.quantity??1)),reasons=[];
  if(!q)reasons.push('variant_quote_missing');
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
 const exact=total('exact'),estimated=total('estimated'),high=exact.high+estimated.high;
 const feasibility=manifest.feasibility??{status:'unknown',reason:'manifest_feasibility_missing'};
 const status=unknown.length||!rows.length||feasibility.status!=='pass'||budgetContext.status!=='confirmed'?'unconfirmed':rows.some(r=>r.cost_class==='estimated')?'estimated':budgetChaos==null?'priced':high<=budgetChaos?'within_budget':'over_budget';
 return {schema:'poe-kit-budget/2',identity_schema:IDENTITY_SCHEMA,status,budget_chaos:budgetChaos,budget_context:budgetContext,quote_transition:data?.schema==='poe-local-prices/1'?{status:'new_evidence_required',from:data.schema,to:'poe-local-prices/2',identity_schema:IDENTITY_SCHEMA}:null,exact_chaos:exact,estimated_chaos:estimated,known_high_chaos:high,unknown,components:rows,feasibility,league,platform,xml_sha256:manifest.xml_sha256,omitted:manifest.omitted??[],limitations:manifest.limitations};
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
