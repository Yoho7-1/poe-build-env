// Magic/normal flask cost as a complete craft (package M, wave 4; user decision 09.12.2026 relayed by the
// coordinator: flasks are bought from an NPC and finished by the player). The estimate is craft_estimated; the
// ledger confirms it only through craftUpperBound (class craft_upper_bound_confirmed), never as a quote.
//
// total = NPC base (assumed upper bound) + explicit affixes (p90 spend of Transmutation then Alteration, simulated by
//         magicCraftPrice) + quality (Glassblower's Bauble count upper bound) + enchant (bench craft, exact recipe cost).
// Any operation outside these four (anoint, eldritch or unknown implicit, quality above the currency cap, an enchant
// that is not a bench recipe, a base not from the flask classes) keeps the row unknown with a reason.
import {magicCraftPrice} from './rare-craft-price.mjs';
import {toChaos} from './craft-estimate.mjs';
import {loadCatalog} from '../experiments/craft-lab/v2/catalog.mjs';

export const FLASK_SCHEMA='poe-flask-craft-price/1';
export const FLASK_CLASSES=Object.freeze(['LifeFlask','ManaFlask','HybridFlask','UtilityFlask','UtilityFlaskCritical']);
export const QUALITY_CURRENCY="Glassblower's Bauble";
// Assumptions are explicit and overridable (options.rules); provenance says what is not verified.
export const FLASK_RULES=Object.freeze({
 decision:'user decision 09.12.2026 (via coordinator, package M): flask bases bought from an NPC, finished by the player',
 npc_base:{bound:{'Chaos Orb':1},provenance:'assumed',note:'NPC flask prices are fractions of lesser currency; bounded at 1 Chaos Orb per base. Vendor stock per base type is not recorded locally (unverified).'},
 // Vendor item level is not recorded locally. Affixes that need a higher item level need a dropped base: unknown.
 npc_item_level_max:{value:60,provenance:'assumed',note:'conservative campaign-vendor item level; a target modifier above it needs a dropped base (not priced)'},
 quality:{cap:20,min_gain_per_orb:1,provenance:'game rule',note:'each Glassblower\'s Bauble adds at least 1% (rarity/item-level rules only raise it); the bound is one orb per quality point'},
});
let cached=null;const catalog=()=>cached??=loadCatalog();
const round2=x=>Math.round(x*100)/100;
export const isFlaskAcquisition=a=>FLASK_CLASSES.includes((a?.operations??[]).find(o=>o.op==='base')?.item_class);

// Bench recipe that adds this enchant text to the flask class: {recipe, cost:{currency name: count}} or null.
export function flaskEnchantRecipe(text,itemClass,{cat=catalog()}={}){
 const want=String(text??'').replace(/^\{[^}]*\}/,'').trim().toLowerCase();
 for(const r of cat.recipes.values()){
  const id=r.actions?.add_enchant_mod;if(!id||!(r.item_classes??[]).includes(itemClass))continue;
  if(String(cat.mods.get(id)?.text??'').trim().toLowerCase()!==want)continue;
  return {recipe:r.id,mod:id,master:r.master??null,cost:Object.fromEntries(Object.entries(r.cost??{}).map(([cid,n])=>[cat.allBases.get(cid)?.name??cid,n]))};
 }
 return null;
}
const addCounts=(a,b)=>{const o={...a};for(const [k,n] of Object.entries(b))o[k]=(o[k]??0)+n;return o;};

// flaskCraftPrice(acquisition, {prices, episodes, seed, rules, magicPrice}) -> poe-flask-craft-price/1 with the
// fields craftUpperBound reads (status, total{low,mean,high,complete,base_included}, price_dates, base_component).
// Returns null for a non-flask acquisition (the caller keeps its own route).
export function flaskCraftPrice(acquisition,{prices=null,episodes=40,seed=1,rules=FLASK_RULES,magicPrice=magicCraftPrice,cat=null}={}){
 if(!isFlaskAcquisition(acquisition))return null;
 const ops=acquisition.operations??[],base=ops.find(o=>o.op==='base');
 const head={schema:FLASK_SCHEMA,slot:acquisition.slot??null,base:acquisition.base??null,item_class:base.item_class,model:'craft-lab-v2 + flask finish rules',game_validated:false,rules:{decision:rules.decision,npc_base:rules.npc_base,npc_item_level_max:rules.npc_item_level_max,quality:rules.quality}};
 const out=(status,reason,extra={})=>({...head,status,cost_class:status==='estimated'?'craft_estimated':'unknown',reason,...extra});
 if(acquisition.structural?.status==='fail')return out('not_estimable','item_structurally_impossible');
 if(!acquisition.complete)return out('not_estimable','acquisition_incomplete',{reasons:acquisition.reasons??[]});
 const blockers=[...ops.filter(o=>o.op==='anoint').map(()=>'anoint_on_flask'),...ops.filter(o=>o.op==='implicit'&&o.source!=='base').map(o=>'implicit_outside_route:'+o.mod),...ops.filter(o=>o.op==='sockets').map(()=>'sockets_on_flask')];
 if(blockers.length)return out('not_estimable',blockers[0],{reasons:blockers});
 // Item level: the highest natural modifier requirement must be reachable on an NPC base.
 const need=base.item_level_min??1,cap=rules.npc_item_level_max?.value;
 if(Number.isFinite(cap)&&need>cap)return out('unknown','flask_base_item_level_above_npc_assumption',{item_level_required:need,npc_item_level_max:cap});
 // Finish counts (deterministic upper bounds).
 let counts={},missing=[];const finish=[];
 const quality=ops.find(o=>o.op==='quality')?.value??0;
 if(quality>0){
  if(quality>rules.quality.cap)return out('unknown','quality_above_currency_cap',{quality,cap:rules.quality.cap});
  const n=Math.ceil(quality/rules.quality.min_gain_per_orb);counts=addCounts(counts,{[QUALITY_CURRENCY]:n});finish.push({op:'quality',value:quality,currency:{[QUALITY_CURRENCY]:n},bound:'one orb per quality point'});
 }
 for(const e of ops.filter(o=>o.op==='enchant')){
  const r=flaskEnchantRecipe(e.text,base.item_class,cat?{cat}:{});
  if(!r){missing.push('enchant');finish.push({op:'enchant',text:e.text,status:'unknown',reason:'enchant_not_a_bench_recipe'});continue;}
  counts=addCounts(counts,r.cost);finish.push({op:'enchant',text:e.text,recipe:r.recipe,master:r.master,currency:r.cost,bound:'exact bench cost'});
 }
 if(missing.length)return out('unknown','enchant_not_a_bench_recipe',{finish});
 const fin=toChaos(addCounts(counts,rules.npc_base.bound),prices);
 if(!Number.isFinite(fin.chaos))return out('unknown',fin.reason??'currency_price_unknown',{missing:fin.missing??[],finish});
 const baseChaos=toChaos(rules.npc_base.bound,prices).chaos,finishChaos=round2(fin.chaos-baseChaos);
 // Explicit affixes: alteration route on the base (base and finish excluded there, added here).
 const m=magicPrice(acquisition,{prices,episodes,seed,base_cost:'omitted'});
 if(m?.status!=='estimated')return out(m?.status==='not_estimable'?'not_estimable':'unknown',m?.reason??'magic_route_unknown',{route:m??null,finish});
 const spend=m.spend_per_success??{p10:0,renewal_mean:0,p90:0},dates=[...new Set([...(m.price_dates??[]),...(fin.dates??[])])].sort();
 // A dated date for the base bound: the Currency snapshot the finish was priced on (Chaos Orb alone has no date).
 const baseDate=dates.at(-1)??toChaos({[QUALITY_CURRENCY]:1},prices).dates?.[0]??null;
 const fixed=baseChaos+finishChaos;
 return out('estimated',null,{best_route:m.best_route,spend_per_success:spend,route_options:m.options??null,price_dates:dates,finish,finish_chaos:finishChaos,
  base_component:{status:'estimated',source:'npc_vendor_rule (assumed upper bound)',chaos:baseChaos,date:baseDate,item_level_required:need},
  excluded_operations:[],
  total:{low:round2(spend.p10+fixed),mean:round2(spend.renewal_mean+fixed),high:round2(spend.p90+fixed),budget_value:'high (p90 of the alteration route + fixed finish and base bounds)',base_included:true,base_omitted_by_request:false,complete:true,lower_bound_only_for:[]}});
}
