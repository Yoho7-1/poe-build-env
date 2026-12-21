// Market-snapshot confirmation (user decision 09.12.2026): a dated poe.ninja exact-variant line of the same
// league/platform, at most 7 days old, counts as a confirmed price AND availability for that component.
// It is a separate class (market_snapshot_confirmed), never a user quote, and it carries source/date/snapshot.
// Estimated rows stay estimated, unknown rows stay unknown. A stale snapshot, another market, an ambiguous
// line, inconsistent_currency_conversion in the line's category or delivered extras the line cannot price
// (anoint, enchant, crafted mods, eldritch implicits, corruption implicits) give no confirmation.
import {componentsFromItem,quoteAny} from './design-variants.mjs';

export const MARKET_CONFIRMED='market_snapshot_confirmed';
export const MARKET_CONFIRMED_SOURCE='user decision 09.12.2026: dated poe.ninja prices are the confirmed price source';
const DAY=86400000;
const lines=t=>String(t??'').replace(/\r/g,'').split('\n').map(s=>s.trim()).filter(Boolean);

// Item text parts a snapshot line of a unique does not price. Rolls and quality stay listed as omitted.
export function deliveredExtras(text){
 const l=lines(text),out=new Set();
 for(const x of l){
  if(/^(?:\{[^}]*\})*Allocates /.test(x))out.add('anoint');
  if(/^\{crafted\}/.test(x))out.add('crafted_mods');
  if(/^\{enchant\}/.test(x)||/^Enchant/i.test(x))out.add('enchant');
  if(/^\{(?:exarch|eater)\}/.test(x))out.add('eldritch_implicits');
 }
 if(l.includes('Corrupted'))out.add('corruption');
 // The snapshot has one line for every gem this amulet can roll: the price of a named gem is not in it.
 if(l.includes("Replica Dragonfang's Flight"))out.add('gem_variant');
 return [...out];
}

// Why a row has no market component. Flasks, magic/normal and rare items are base+affix kinds: no feed line
// prices a finished item of that kind, so they are never matched (the DB being available or not is separate).
export function marketComponent(r){
 // Tattoo / Runegraft: the delivered item is the named transformation consumed on the node (exchange line).
 if(r.kind==='tree_transformation'){const name=String(r.description??'').trim();return /^(?:Tattoo|Runegraft) of /.test(name)?{component:{kind:'tree_transformation',name}}:{component:null,reason:'tree_transformation: not a Tattoo or Runegraft ('+(name||'no name')+')'};}
 if(r.acquisition&&r.acquisition.route!=='vendor_level_1')return {component:null,reason:'rare: no feed prices a finished rare'};
 if(r.kind==='gem_quality')return {component:{kind:'currency',name:"Gemcutter's Prism"}};
 if(r.kind==='gem'){const m=/^(.+) (\d+)\/(\d+)$/.exec(r.description??'');return m?{component:{kind:'gem',name:m[1],support:true,gem_level:Number(m[2]),gem_quality:Number(m[3])}}:{component:null,reason:'gem description not parsed'};}
 const c=componentsFromItem(String(r.id??'').replace(/^(item|jewel):/,''),r.description??'')[0];
 if(c&&['unique','cluster'].includes(c.kind))return {component:c};
 if(c?.kind==='rare'&&c.rarity!=='rare')return {component:null,reason:`${c.rarity??'non-unique'} item (${c.base}): no feed prices a finished ${/Flask$/.test(c.base??'')?'flask':'item'} of this rarity; base + affixes is a craft, not a snapshot line`};
 return {component:null,reason:'component kind not in feed'};
}

const categoryOf=ref=>ref?.category??/poe\.ninja economy (\w+) snapshot/.exec(ref?.source??'')?.[1]??null;
// Dated market reference for one quote-request/manifest row. ctx null means the price DB is unavailable.
export function marketReferenceFor(r,ctx){
 const {component,reason}=marketComponent(r);
 if(!component)return {cost_class:'unknown',reason};
 if(!ctx)return {cost_class:'unknown',reason:'price database unavailable'};
 const q=quoteAny(component,ctx),category=q.category??categoryOf(q);
 const extras=['unique','cluster'].includes(component.kind)?deliveredExtras(r.description):[];
 return {cost_class:q.cost_class==='unknown'?'unknown':'estimated',snapshot_cost_class:q.cost_class,scope:'market_reference',chaos:q.chaos??null,chaos_range:q.chaos_range??null,unit:'per_item',source:q.source??null,date:q.date??null,league:q.league??ctx.league,platform:q.platform??ctx.platform,snapshot_id:q.snapshot_id??null,category,method:q.method??null,warnings:(q.warnings??[]).map(w=>w.code),conversion_conflict:category?!!ctx.inconsistent_categories?.has?.(category):null,delivered_extras:extras,omitted:['delivered rolls','Links/colors','corruption/implicits/anoint','Cluster explicit notables','acquisition operations'],quantity:r.quantity??1,...(q.cost_class==='unknown'?{reason:q.warnings?.[0]?.detail??'not in feed'}:{})};
}

// Pure decision on a market reference. conflicts: Set of categories flagged inconsistent_currency_conversion
// (falls back to ref.conversion_conflict). Returns the confirmed quote or the reasons it is not confirmed.
export function confirmMarketReference(ref,{league,platform,quantity=ref?.quantity??1,now=Date.now(),maxAgeDays=7,conflicts=null}={}){
 const reasons=[];
 if(!ref||ref.scope!=='market_reference')return {status:'not_confirmed',reasons:[ref?.reason?'no_snapshot_line':'market_reference_missing']};
 if(ref.snapshot_cost_class!=='exact'||ref.method!=='snapshot_exact_variant')reasons.push('snapshot_not_exact_variant');
 if((ref.warnings??[]).some(w=>w!=='stale_snapshot'))reasons.push('snapshot_variant_ambiguous');
 if(!league||!platform||ref.league!==league||ref.platform!==platform)reasons.push('snapshot_market_mismatch');
 const t=Date.parse(ref.date);if(!Number.isFinite(t)||t>now||now-t>maxAgeDays*DAY)reasons.push('snapshot_outside_window');
 const category=categoryOf(ref);
 if(conflicts?conflicts.has(category):ref.conversion_conflict!==false)reasons.push('inconsistent_currency_conversion');
 if(!Number.isFinite(ref.chaos)||ref.chaos<0||!ref.source||!ref.snapshot_id)reasons.push('snapshot_price_missing');
 if(ref.delivered_extras?.length)reasons.push('delivered_operations_not_in_snapshot');
 if(!Number.isInteger(quantity)||quantity<1)reasons.push('copy_quantity_unconfirmed');
 if(reasons.length)return {status:'not_confirmed',reasons};
 const total=Math.round(ref.chaos*quantity*100)/100;
 return {status:'confirmed',reasons:[],quote:{cost_class:MARKET_CONFIRMED,user_quote:false,covers:['price','availability'],decision:MARKET_CONFIRMED_SOURCE,currency:'chaos',unit_chaos:ref.chaos,quantity,low:total,high:total,source:ref.source,date:ref.date,snapshot_id:ref.snapshot_id,category,league,platform,max_age_days:maxAgeDays,omitted:['delivered rolls and quality','listing-level availability (snapshot line, not a trade listing)']}};
}

// Request opt-out: request.acquisition.market_snapshot_confirmation === false. Default (null/absent) follows
// the recorded user decision and is on; keeping it out of the request keeps scoreboard task_set_sha256 stable.
export function marketConfirmationEnabled(request){return request?.acquisition?.market_snapshot_confirmation!==false;}
