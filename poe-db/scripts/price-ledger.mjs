import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {readBuild} from './analysis-candidates.mjs';
import {flags,readJson} from './workspace.mjs';
import {isRareText,rareAcquisition} from './design-acquisition.mjs';
const digest=x=>createHash('sha256').update(x.replace(/\r/g,'').trim()).digest('hex');
// A quote is for a complete delivered item (including sockets, implicits and anoint),
// never for a base multiplied by an affix difficulty factor.
export function kitManifest(xml){
 const b=readBuild(xml),rows=[];
 for(const [slot,text] of b.slots)rows.push({id:'item:'+slot,kind:'item',variant:digest(text),description:text,includes:['links','implicits','anoint','operations'],...(isRareText(text)?{acquisition:rareAcquisition(text,{slot})}:{})});
 for(const [node,text] of b.jewels)if(text)rows.push({id:'jewel:'+node,kind:/Cluster Jewel/i.test(text)?'cluster':'jewel',variant:digest(text),description:text,includes:['operations']});
 for(const g of b.groups.filter(g=>g.enabled&&!g.source))for(const gem of g.gems)rows.push({id:`gem:${g.index}:${gem.index}`,kind:'gem',variant:digest(JSON.stringify({name:gem.name,level:gem.level,quality:gem.quality})),description:`${gem.name} ${gem.level}/${gem.quality}`});
 return {schema:'poe-kit-manifest/1',xml_sha256:digest(fs.readFileSync(xml,'utf8')),components:rows,limitations:['Active item/skill/tree sets only; alternate sets omitted','Nested Clusters acquisition omitted until reproduced','Complete item quotes must explicitly include all listed operations','Rare acquisition lists operations only; route probability and cost are not modelled']};
}
export function importLocalQuotes(file){
 const data=typeof file==='string'?readJson(file):structuredClone(file);
 if(data.schema!=='poe-local-prices/1'||!data.league||!data.platform||!Array.isArray(data.quotes))throw Error('Expected poe-local-prices/1 with league, platform and quotes');
 const seen=new Set();
 for(const q of data.quotes){
  if(!q.id||!/^[a-f0-9]{64}$/.test(q.variant??'')||!q.source||!Number.isFinite(Date.parse(q.date))||!['exact','estimated'].includes(q.cost_class)||!['chaos','divine'].includes(q.currency)||!Number.isFinite(q.low)||!Number.isFinite(q.high)||q.low<0||q.high<q.low)throw Error('Invalid dated variant quote: '+q.id);
  const key=q.id+':'+q.variant;if(seen.has(key))throw Error('Duplicate quote: '+q.id);seen.add(key);
  if(q.cost_class==='exact'&&q.low!==q.high)throw Error('Exact quote requires equal bounds');
 }
 return data;
}
export function quoteKit(manifest,data,{league=null,platform=null,budgetChaos=null,maxAgeDays=7,now=Date.now()}={}){
 if(data)data=importLocalQuotes(data);
 const rows=manifest.components.map(c=>{
  const q=data?.quotes.find(q=>q.id===c.id&&q.variant===c.variant);
  const reasons=[];
  if(!q)reasons.push('variant_quote_missing');
  else{
   if(!league||!platform||data.league!==league||data.platform!==platform)reasons.push('market_context_unconfirmed');
   if(now-Date.parse(q.date)>maxAgeDays*86400000||Date.parse(q.date)>now)reasons.push('quote_date_outside_window');
   if(q.currency!=='chaos'){
    const fx=data.conversion;
    if(!fx || fx.from!=='divine' || fx.to!=='chaos' || fx.league!==league || fx.platform!==platform || fx.confirmed!==true || !fx.source || !Number.isFinite(fx.rate) || fx.rate<=0 || !Number.isFinite(Date.parse(fx.date)) || now-Date.parse(fx.date)>maxAgeDays*86400000 || Date.parse(fx.date)>now)reasons.push('currency_conversion_unconfirmed');
   }
   if(q.availability?.status!=='confirmed'||!q.availability?.source)reasons.push('acquisition_unconfirmed');
   if(c.includes?.some(k=>!q.includes?.includes(k)))reasons.push('complete_item_operations_unconfirmed');
  }
  return {...c,quote:q??null,cost_class:reasons.length?'unknown':q.cost_class,reasons};
 });
 const unknown=rows.filter(r=>r.cost_class==='unknown').map(r=>({id:r.id,reasons:r.reasons}));
 const total=k=>rows.filter(r=>r.cost_class===k).reduce((v,r)=>({low:v.low+r.quote.low*(r.quote.currency==='divine'?data.conversion.rate:1),high:v.high+r.quote.high*(r.quote.currency==='divine'?data.conversion.rate:1)}),{low:0,high:0});
 const exact=total('exact'),estimated=total('estimated'),high=exact.high+estimated.high;
 const status=unknown.length||!rows.length?'unconfirmed':rows.some(r=>r.cost_class==='estimated')?'estimated':budgetChaos==null?'priced':high<=budgetChaos?'within_budget':'over_budget';
 return {schema:'poe-kit-budget/1',status,budget_chaos:budgetChaos,exact_chaos:exact,estimated_chaos:estimated,known_high_chaos:high,unknown,components:rows,league,platform,xml_sha256:manifest.xml_sha256,limitations:manifest.limitations};
}
export async function ledgerCommand(args){
 const {positional,options}=flags(args,['xml','quotes','league','platform','budget-chaos','alternatives','out','request','plans'],[]);
 if(!options.xml)throw Error('price ledger --xml file [--quotes dated.json --league name --platform pc --budget-chaos N]');
 const manifest=kitManifest(options.xml);
 if(positional[0]==='manifest')return manifest;
 const budget=options['budget-chaos']==null?null:Number(options['budget-chaos']);
 if(budget!=null&&(!Number.isFinite(budget)||budget<0))throw Error('Invalid chaos budget');
 if(positional[0]==='finalize'){
  const {finalizeKits}=await import('./price-finalize.mjs');
  return finalizeKits({request:options.request?readJson(options.request):null,plans:options.plans,xml:options.xml,alternatives:options.alternatives,quotes:options.quotes,out:options.out,league:options.league,platform:options.platform,budgetChaos:budget});
 }
 return quoteKit(manifest,options.quotes?importLocalQuotes(options.quotes):null,{league:options.league,platform:options.platform,budgetChaos:budget});
}
