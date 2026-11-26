// Read-only knowledge facade over the pinned craft catalog and executable rules.
import {loadCatalog,baseOf,currencyName} from '../experiments/craft-lab/v2/catalog.mjs';
import {currency} from '../experiments/craft-lab/v2/actions/basic.mjs';
import {normalizeAction,costOf} from '../experiments/craft-lab/v2/actions.mjs';
import {rules} from '../experiments/craft-lab/v2/rules.mjs';
import {coverage} from '../experiments/craft-lab/v2/coverage.mjs';
import {emptyItem,itemTags} from '../experiments/craft-lab/v2/item.mjs';
import {pool,tierInfo} from '../experiments/craft-lab/v2/draw.mjs';
import {createSession,step,meets,validateCondition} from '../experiments/craft-lab/v2/session.mjs';
import {flags,readJson} from './workspace.mjs';

const mapAdd=(map,key,id)=>{if(!map.has(key))map.set(key,new Set());map.get(key).add(id);};
let cached;
export function knowledgeIndex(c=loadCatalog()){
 if(cached?.catalog===c)return cached;
 const indices=Object.fromEntries(['mod','base','spawn','generation','stat','group','domain','side','class'].map(k=>[k,new Map()]));
 for(const m of c.mods.values()){
  for(const t of m.implicit_tags??[])mapAdd(indices.mod,t,m.id);
  for(const r of m.spawn_weights??[])mapAdd(indices.spawn,r.tag,m.id);
  for(const r of m.generation_weights??[])mapAdd(indices.generation,r.tag,m.id);
  for(const r of m.stats??[])mapAdd(indices.stat,r.id,m.id);
  for(const g of m.groups??[])mapAdd(indices.group,g,m.id);
  mapAdd(indices.domain,m.domain,m.id);mapAdd(indices.side,m.generation_type,m.id);
 }
 for(const b of c.bases.values()){for(const t of b.tags??[])mapAdd(indices.base,t,b.id);mapAdd(indices.class,b.item_class,b.id);}
 cached={catalog:c,indices};return cached;
}
const evidence=ids=>ids.filter(id=>rules[id]).map(id=>({id,...rules[id]}));
const activeActions=r=>Object.fromEntries(Object.entries(r.actions).filter(([,v])=>v!==null&&v!==false));
const windowRows=(rows,limit)=>({total:rows.length,omitted:Math.max(0,rows.length-limit),rows:rows.slice(0,limit)});
const contains=(x,q)=>!q||JSON.stringify(x).toLowerCase().includes(q.toLowerCase());
const integer=(v,fallback,min=1,max=100)=>{const n=v==null?fallback:Number(v);if(!Number.isSafeInteger(n)||n<min||n>max)throw Error('Invalid integer: '+v);return n;};

export function knowledgeInventory(c=loadCatalog()){
 const i=knowledgeIndex(c).indices;
 const currencies=[...c.allBases.values()].filter(b=>['StackableCurrency','Currency','DelveStackableSocketableCurrency','Omen'].includes(b.item_class)||b.id.startsWith('Metadata/Items/Currency/'));
 const supported=currencies.filter(b=>Object.hasOwn(currency,b.name));
 return {schema:'poe-knowledge-inventory/1',patch:c.lock.patch,source_version:c.lock.source_version,contract:c.contract,network_required:false,complete:false,game_validated:false,
 counts:{bases:c.bases.size,mods:c.mods.size,bench_recipes:c.recipes.size,currency_records:currencies.length,currency_records_with_handler:supported.length,currency_handlers:Object.keys(currency).length,essences:c.essences.size,fossil_records:c.fossils.size,named_fossils:[...c.fossils.values()].filter(f=>f.name).length,rules:Object.keys(rules).length,tags:Object.fromEntries(Object.entries(i).map(([k,v])=>[k,v.size]))},
 sources:c.lock.sources.map(s=>({file:s.file,sha256:s.sha256,obtained_at:s.obtained_at})),
 matrix:[{family:'base_mod_bench_data',documented:true,implemented:true,testing:'targeted_controls_only',game_validated:false,search:'partial'},...coverage.implemented.map(r=>({family:r.family,scope:r.items,implemented:true,testing:'see_targeted_tests_not_exhaustive',game_validated:false,search:'not_established_per_operation'}))],
 gaps:coverage.gaps,prior_patch_rules:Object.entries(rules).filter(([,r])=>!r.patch.startsWith('3.30')).length,
 limitations:['Client presence is not league acquisition','Rule provenance/confidence is retained; prior-patch claims are not newly verified','Catalog coverage does not prove every action is executable on every item','Indices classify data; no global optimum or market claim']};
}

export function searchMods(options={},c=loadCatalog()){
 const idx=knowledgeIndex(c).indices, filters=[['mod',options.tag],['spawn',options['spawn-tag']],['stat',options.stat],['group',options.group],['domain',options.domain],['side',options.side]];
 let ids=null;
 for(const [ns,key] of filters)if(key!=null){const found=idx[ns].get(key)??new Set();ids=ids===null?new Set(found):new Set([...ids].filter(id=>found.has(id)));}
 if(options.id)ids=new Set(ids===null?[options.id]:[...ids].filter(id=>id===options.id));
 let item=null,eligible=null;
 if(options.base){const b=baseOf(c,options.base);item=emptyItem(b,integer(options.ilvl,null,1,100));item.rarity='rare';if(options.influence)item.influences=[options.influence];eligible=new Map(pool(c,item).rows.map(r=>[r.id,r]));ids=ids===null?new Set(eligible.keys()):new Set([...ids].filter(id=>eligible.has(id)));}
 else if(options.ilvl||options.influence)throw Error('--ilvl/--influence require --base');
 const rows=[...(ids??c.mods.keys())].map(id=>c.mods.get(id)).filter(Boolean).filter(m=>contains([m.id,m.name,m.text,m.stats],options.match)).map(m=>({id:m.id,name:m.name,text:m.text??null,domain:m.domain,side:m.generation_type,type:m.type,groups:m.groups,required_level:m.required_level,mod_tags:m.implicit_tags,stats:m.stats,
 ...(item?{effective_weight:eligible.get(m.id).weight,tier:tierInfo(c,item,m).tier}:{effective_weight:null}),
 ...(options.id?{spawn_weights:m.spawn_weights,generation_weights:m.generation_weights,is_essence_only:m.is_essence_only}:{}),
 }));
 return {schema:'poe-knowledge-mod-search/1',context:item?{base:item.base_id,ilvl:item.item_level,influences:item.influences,item_tags:[...itemTags(c,item)],assumption:'empty rare item; no existing affixes/metamods'}:null,...windowRows(rows,integer(options.limit,10,1,500)),note:'Tag filters are exact and ANDed; weights apply only in explicit base context. No price or acquisition claim.'};
}

export function harvestRecipes(){
 const result=[];
 for(const [method,ruleId] of [['reforge','harvest.tagged_cost'],['augment','harvest.augment']])for(const [tag,cost] of Object.entries(rules[ruleId].value))result.push({id:'harvest:'+method+':'+tag,action:{type:'harvest',method,tag},cost:{...cost,...(method==='augment'?{'Sacred Crystallised Lifeforce':1}:{})},evidence:evidence([ruleId]),applicability:'requires_item_probe'});
 for(const method of ['more_likely','less_likely','influence_reforge']){const id=method==='influence_reforge'?'harvest.influence_reforge':'harvest.likelihood';result.push({id:'harvest:'+method,action:{type:'harvest',method},cost:method==='influence_reforge'?rules[id].value:rules[id].value.cost,evidence:evidence([id]),applicability:'requires_item_probe'});}
 for(const kind of ['resistance','damage'])for(const from of ['fire','cold','lightning'])for(const to of ['fire','cold','lightning'])if(from!==to)result.push({id:`harvest:swap:${kind}:${from}:${to}`,action:{type:'harvest',method:'swap',kind,from,to},cost:null,cost_constraints:{lifeforce_types:2,amount_each:300,rancour:kind==='damage'?1:0},evidence:evidence(['harvest.swap','harvest.swap_cost_330']),unknown:['identity_of_two_lifeforce_types_requires_explicit_evidence'],applicability:'requires_item_probe'});
 return result;
}

// Prices are resource units, never finished-item quotes. Partial sums are not totals.
export function priceResources(resources,prices,{league=null,platform=null,now=Date.now(),maxAgeDays=7}={}){
 const entries=Object.entries(resources);if(entries.some(([k,n])=>!k||!Number.isSafeInteger(n)||n<=0))throw Error('Invalid resource vector');
 if(!Number.isFinite(now)||!Number.isFinite(maxAgeDays)||maxAgeDays<0)throw Error('Invalid price window');
 if(prices&&(prices.schema!=='poe-resource-prices/1'||!Array.isArray(prices.quotes)))throw Error('Expected poe-resource-prices/1');
 for(const [k,v] of Object.entries({league,platform}))if(v!=null&&prices?.[k]!=null&&v!==prices[k])throw Error('Conflicting resource market '+k);
 const context={league:league??prices?.league??null,platform:platform??prices?.platform??null};
 for(const v of Object.values(context))if(v!=null&&(typeof v!=='string'||!v.trim()))throw Error('Invalid resource market context');
 const seen=new Set();for(const q of prices?.quotes??[]){if(!q.resource||seen.has(q.resource))throw Error('Duplicate or missing resource quote');seen.add(q.resource);if(q.currency!=='chaos'||!Number.isFinite(q.unit_chaos)||q.unit_chaos<=0||typeof q.source!=='string'||!q.source.trim()||typeof q.date!=='string'||!Number.isFinite(Date.parse(q.date)))throw Error('Invalid dated Chaos resource quote');}
 const rows=entries.map(([resource,quantity])=>{const q=prices?.quotes.find(q=>q.resource===resource);const reasons=[];if(!q)reasons.push('missing_quote');if(!context.league||!context.platform)reasons.push('market_context_unknown');if(q&&!Number.isFinite(quantity*q.unit_chaos))reasons.push('price_overflow');if(q&&(Date.parse(q.date)>now||now-Date.parse(q.date)>maxAgeDays*86400000))reasons.push('stale_or_future_quote');return {resource,quantity,status:reasons.length?'unknown':'estimated',chaos:reasons.length?null:quantity*q.unit_chaos,quote:q??null,reasons};});
 const complete=rows.length>0&&rows.every(r=>r.status==='estimated');return {status:complete?'estimated':'unknown',...context,total_chaos:complete?rows.reduce((s,r)=>s+r.chaos,0):null,known_subtotal_chaos:rows.reduce((s,r)=>s+(r.chaos??0),0),rows,note:'Single-operation resource estimate; excludes start item, unlock/acquisition, failures and retries. Never within_budget or exact delivered price.'};
}

export function operationCost({action,scenario=null,prices=null,league=null,platform=null},c=loadCatalog()){
 action=normalizeAction(action);const session=scenario?createSession(c,scenario):null;
 let resources=null,costError=null;
 try{if(action.type==='bench'&&!session){const r=c.recipes.get(String(action.recipe));if(!r)throw Error('Unknown bench recipe');if(['change_socket_count','link_sockets','color_sockets'].some(k=>r.actions[k]))throw Error('Socket recipe cost requires item context (corrupted surcharge)');}resources=costOf(c,action,session?.item);if(Object.values(resources).some(n=>!Number.isSafeInteger(n)||n<=0))throw Error('Invalid operation resource amounts');}catch(e){resources=null;costError=e.message;}
 let applicability={status:'unknown',reason:'item_scenario_not_supplied'};
 if(session){try{const next=step(c,session,action);applicability={status:'model_probe_pass',seed:scenario.seed,rules:evidence(next.history.at(-1).rules),note:'One seeded model execution, not exhaustive legality or a game test'};}catch(e){applicability={status:'model_probe_rejected',reason:e.message};}}
 const ids=action.type==='currency'?currency[action.name].rules:action.type==='harvest'?Object.keys(rules).filter(k=>k.startsWith('harvest.')):[];
 return {schema:'poe-operation-cost/1',action,contract:c.contract,resource_status:resources===null?'unknown':'modelled',resources,cost_error:costError,applicability,evidence:evidence(ids),monetary:resources&&Object.keys(resources).length?priceResources(resources,prices,{league,platform}):{status:'unknown',total_chaos:null,reason:'resource_cost_unknown_or_not_accounted'},unlock:action.type==='bench'?{status:scenario?.unlocked_recipes?.includes?.(String(action.recipe))?'caller_asserted':scenario?.unlocked_recipes==='all_assumed'?'assumed':'unknown',source:null}:null,game_validated:false};
}

export function knowledgeCommand(args){
 const [op='help',...rest]=args;
 if(op==='help')return {usage:knowledgeHelp};
 const specs={coverage:[],plan:["file","episodes","limit"],inventory:[],mods:['match','limit','tag','spawn-tag','stat','group','domain','side','base','ilvl','influence','id'],sources:['id'],tags:['namespace','match','limit'],currencies:['match','id','limit'],bases:['tag','class','id','match','limit'],bench:['base','class','tag','stat','id','match','limit'],harvest:['id','match','limit'],cost:['action-file','scenario','prices','league','platform'],route:['file','episodes','prices','league','platform']};
 if(!Object.hasOwn(specs,op))throw Error('Unknown knowledge operation');
 const {options:o,positional}=flags(rest,specs[op],[]);if(positional.length)throw Error('Unexpected positional arguments');
 const c=loadCatalog(),limit=integer(o.limit,10,1,500);
 if(op==='coverage')return recipeCoverage(c);
 if(op==='plan'){if(!o.file)throw Error('--file required');return planImprovements(readJson(o.file),{episodes:integer(o.episodes,8,1,128),limit},c);}
 if(op==='inventory')return knowledgeInventory(c);
 if(op==='mods')return searchMods(o,c);
 if(op==='sources'){if(!o.id)throw Error('--id MOD_ID required');return modSources(o.id,c);}
 if(op==='route'){if(!o.file)throw Error('--file required');return estimateRoute(readJson(o.file),{episodes:integer(o.episodes,16,1,128),prices:o.prices?readJson(o.prices):null,league:o.league,platform:o.platform},c);}
 if(op==='cost'){if(!o['action-file'])throw Error('--action-file required');return operationCost({action:readJson(o['action-file']),scenario:o.scenario?readJson(o.scenario):null,prices:o.prices?readJson(o.prices):null,league:o.league,platform:o.platform},c);}
 let rows;
 if(op==='tags'){const ns=o.namespace??'mod',index=knowledgeIndex(c).indices[ns];if(!index)throw Error('Unknown tag namespace');rows=[...index].map(([id,ids])=>({id,namespace:ns,records:ids.size})).filter(r=>contains(r.id,o.match));}
 else if(op==='currencies')rows=[...c.allBases.values()].filter(b=>['StackableCurrency','Currency','DelveStackableSocketableCurrency','Omen'].includes(b.item_class)||b.id.startsWith('Metadata/Items/Currency/')).map(b=>({id:b.id,name:b.name,item_class:b.item_class,tags:b.tags,release_state:b.release_state,implemented:Object.hasOwn(currency,b.name),action:Object.hasOwn(currency,b.name)?{type:'currency',name:b.name}:null,evidence:Object.hasOwn(currency,b.name)?evidence(currency[b.name].rules):[],acquisition:'unknown'})).filter(r=>(!o.id||r.id===o.id)&&contains([r.id,r.name,r.tags],o.match));
 else if(op==='bases'){const idx=knowledgeIndex(c).indices;let ids=o.tag?idx.base.get(o.tag)??new Set():c.bases.keys();rows=[...ids].map(id=>c.bases.get(id)).filter(b=>(!o.class||b.item_class===o.class)&&(!o.id||b.id===o.id)&&contains([b.id,b.name,b.tags],o.match)).map(b=>({id:b.id,name:b.name,item_class:b.item_class,domain:b.domain,drop_level:b.drop_level,base_tags:b.tags,acquisition:'unknown'}));}
 else if(op==='bench'){const cls=o.base?baseOf(c,o.base).item_class:o.class;rows=[...c.recipes.values()].filter(r=>(!o.id||r.id===o.id)&&(!cls||r.item_classes.includes(cls))&&(!o.tag||c.mods.get(r.actions.add_explicit_mod)?.implicit_tags.includes(o.tag))&&(!o.stat||c.mods.get(r.actions.add_explicit_mod)?.stats.some(s=>s.id===o.stat))).map(r=>({id:r.id,actions:activeActions(r),text:c.mods.get(r.actions.add_explicit_mod)?.text??null,item_classes:r.item_classes,base_cost:Object.fromEntries(Object.entries(r.cost).map(([id,n])=>[currencyName(c,id),n])),provenance:c.lock.sources.filter(s=>s.file.endsWith('crafting_bench_options.json')),unlock:{status:'unknown',source:null},applicability:'requires_item_probe',...(o.id?{raw:r}:{})})).filter(r=>contains(r,o.match));}
 else if(op==='harvest')rows=harvestRecipes().filter(r=>(!o.id||r.id===o.id)&&contains(r,o.match));
 else throw Error('Unknown knowledge operation');
 return {schema:'poe-knowledge-query/1',patch:c.lock.patch,contract:c.contract,...windowRows(rows,limit),note:'Local pinned data/model; presence does not prove acquisition. Lists are bounded; omitted is not absence.'};
}
export const knowledgeHelp={
 'knowledge coverage':'Bench handler families, conditions, provenance and actionable evidence gaps',
 'knowledge plan --file scenario.json [--episodes 8 --limit 10]':'Goal-directed one-step Bench/Harvest routes on an actual item; requires target, checks model legality, preserves unknown acquisition',
 'knowledge sources --id MOD_ID':'Exact bench/essence links and tag-based Harvest/fossil candidates; candidates require base/item legality checks',
 'knowledge route --file route.json [--episodes 16] [--prices prices.json --league NAME --platform pc]':'Bounded fixed-route model samples, resource spend, target success and losses; no policy optimization or acquisition proof',
 'knowledge inventory':'Coverage matrix, pinned sources, gaps and counts; read-only/offline',
 'knowledge currencies|bases|bench|harvest [--match text] [--id ID] [--limit 10]':'Catalog and provenance; bases support --tag/--class, bench supports --base/--class/--tag/--stat; Harvest includes unknown swap costs',
 'knowledge tags [--namespace mod|base|spawn|generation|stat|group|domain|side|class] [--match text]':'Typed exact indices; namespaces are not interchangeable',
 'knowledge mods [--tag TAG] [--spawn-tag TAG] [--stat ID] [--group ID] [--domain D] [--side prefix] [--base NAME --ilvl N --influence Shaper] [--match text] [--id ID] [--limit 10]':'AND filters; eligible empty-item pool and tiers use the existing craft engine, no manual weight calculation',
 'knowledge cost --action-file action.json [--scenario scenario.json] [--prices prices.json --league NAME --platform pc]':'Resource vector + optional dated resource estimate and seeded item applicability probe; never a delivered quote'
};

export function modSources(id,c=loadCatalog()){
 const m=c.mods.get(id);if(!m)throw Error('Unknown modifier ID');
 const tags=new Set(m.implicit_tags);
 return {schema:'poe-mod-sources/1',mod:id,domain:m.domain,side:m.generation_type,mod_tags:m.implicit_tags,
 bench:[...c.recipes.values()].filter(r=>r.actions.add_explicit_mod===id||r.actions.add_enchant_mod===id).map(r=>({recipe:r.id,item_classes:r.item_classes,cost:r.cost})),
 essences:[...c.essences.values()].flatMap(e=>Object.entries(e.mods).filter(([,mod])=>mod===id).map(([item_class])=>({id:e.id,name:e.name,item_class}))),
 fossils:[...c.fossils.values()].filter(f=>f.name&&(f.forced_mods.includes(id)||f.added_mods.includes(id)||[...f.positive_mod_weights,...f.negative_mod_weights].some(w=>tags.has(w.tag)))).map(f=>({id:f.id,name:f.name,relation:f.negative_mod_weights.some(w=>tags.has(w.tag)&&w.weight===0)?'blocks_tag':f.forced_mods.includes(id)?'forces_mod':f.added_mods.includes(id)?'adds_to_pool':'changes_tag_weights',forced:f.forced_mods.includes(id),added:f.added_mods.includes(id),positive:f.positive_mod_weights.filter(w=>tags.has(w.tag)),negative:f.negative_mod_weights.filter(w=>tags.has(w.tag)),allowed_base_tags:f.allowed_tags,forbidden_base_tags:f.forbidden_tags})),
 harvest:harvestRecipes().filter(r=>r.action.tag&&tags.has(r.action.tag)).map(r=>({id:r.id,action:r.action,cost:r.cost,evidence:r.evidence})),
 ordinary_pool:{status:'unknown_until_base_context',spawn_weights:m.spawn_weights,generation_weights:m.generation_weights,required_level:m.required_level,is_essence_only:m.is_essence_only},
 acquisition:'unknown',limitations:['Tag links are candidate routes, not proof this exact mod can spawn','Domain, class, item level, families, metamods and state must be checked','No probabilities or prices inferred from tags']};
}

export function estimateRoute(plan,{episodes=16,prices=null,league=null,platform=null}={},c=loadCatalog()){
 if(plan.schema!=='poe-craft-route/1'||!plan.scenario||!Array.isArray(plan.actions)||!plan.actions.length||plan.actions.length>32)throw Error('Expected bounded poe-craft-route/1 with scenario and 1..32 actions');
 integer(episodes,null,1,128);
 createSession(c,plan.scenario); // Validate the caller's seed and state before deriving episode seeds.
 if(plan.intermediate)validateCondition(c,plan.intermediate);
 const actions=plan.actions.map(normalizeAction),runs=[],aggregate={},errors=new Map();
 for(let i=0;i<episodes;i++){
  let session=createSession(c,{...plan.scenario,seed:(plan.scenario.seed+i)>>>0}),error=null,unknownCost=false;
  let intermediateReached=plan.intermediate?meets(c,session,plan.intermediate):null;
  for(const action of actions){
   if(session.status!=='active'||session.initial.target&&meets(c,session,session.initial.target))break;
   try{const cost=costOf(c,action,session.item);if(!Object.keys(cost).length&&!['unveil','choose_unveil'].includes(action.type))unknownCost=true;session=step(c,session,action);if(plan.intermediate&&meets(c,session,plan.intermediate))intermediateReached=true;}catch(e){error=e.message;errors.set(error,(errors.get(error)??0)+1);break;}
  }
  for(const [name,n] of Object.entries(session.spent).filter(([,n])=>n>0))aggregate[name]=(aggregate[name]??0)+n;
  runs.push({seed:(plan.scenario.seed+i)>>>0,status:session.status,steps:session.revision,target_met:session.initial.target?meets(c,session,session.initial.target):null,intermediate_reached:intermediateReached,intermediate_retained:plan.intermediate?meets(c,session,plan.intermediate):null,resources:Object.fromEntries(Object.entries(session.spent).filter(([,n])=>n>0)),error,unknown_cost:unknownCost});
 }
 const priced=Object.keys(aggregate).length?priceResources(aggregate,prices,{league,platform}):null;
 const quantile=(values,p)=>{const sorted=values.slice().sort((a,b)=>a-b);return sorted[Math.max(0,Math.ceil(p*sorted.length)-1)]??null;};
 const money=r=>{if(r.unknown_cost||!Object.keys(r.resources).length)return null;return priceResources(r.resources,prices,{league,platform}).total_chaos;};
 const amounts=runs.map(money),known=amounts.every(Number.isFinite),targetKnown=plan.scenario.target!=null;
 return {schema:'poe-route-estimate/1',status:'estimated',contract:c.contract,episodes,seed:plan.scenario.seed,policy:'fixed_sequence_stop_on_target_or_error',
 target_successes:targetKnown?runs.filter(r=>r.target_met).length:null,target_success_fraction:targetKnown?runs.filter(r=>r.target_met).length/episodes:null,
 destroyed:runs.filter(r=>r.status==='destroyed').length,errors:[...errors].map(([reason,count])=>({reason,count})),
 intermediate:plan.intermediate?{reached:runs.filter(r=>r.intermediate_reached).length,retained:runs.filter(r=>r.intermediate_retained).length}:null,
 accounting:{start_cost:plan.scenario.start_cost??null,acquisition_status:plan.scenario.start_cost?'caller_supplied_resource_cost_only':'unknown',resource_budget:plan.scenario.budget??null,recovery:'only_explicit_actions_in_fixed_sequence',retry:'only_explicit_repeated_actions'},
 resource_budget_stops:plan.scenario.budget?runs.filter(r=>r.error?.startsWith('Budget exhausted:')).length:null,
 resources:{aggregate,mean_per_episode:Object.fromEntries(Object.entries(aggregate).map(([k,n])=>[k,n/episodes]))},
 monetary:{status:known?'estimated':'unknown',mean_chaos:known?amounts.reduce((a,b)=>a+b,0)/episodes:null,p50_chaos:known?quantile(amounts,.5):null,p90_chaos:known?quantile(amounts,.9):null,quotes:priced},
 runs,game_validated:false,limitations:['Small seeded model sample, not exact probability or game observation','Fixed route, not optimal adaptive policy; failures retain already incurred spend','Initial acquisition omitted unless scenario.start_cost supplied','Unlock assertions and model assumptions inherited from scenario/rules','Empty unaccounted operation costs remain unknown; no exact price or within_budget claim']};
}

// Handler presence is separate from per-item execution and source attestation.
export function recipeCoverage(c=loadCatalog()){
 const supported=new Set(['change_socket_count','link_sockets','color_sockets','remove_crafted_mods','remove_enchantments','add_enchant_mod','reroll_rarity','reroll_rare_mods','add_explicit_mod']);
 const groups=new Map();
 for(const r of c.recipes.values()){
  const names=Object.keys(activeActions(r)).sort(),key=names.join('+')||'empty';
  if(!groups.has(key))groups.set(key,{family:key,recipes:[],handler:names.length===1&&supported.has(names[0])?'implemented':'unsupported',requires_assumed_odds:names.includes('reroll_rarity'),masters:new Set(),bench_tiers:new Set(),missing_mods:[]});
  const g=groups.get(key);g.recipes.push(r.id);if(r.master)g.masters.add(r.master);if(r.bench_tier!=null)g.bench_tiers.add(r.bench_tier);
  for(const name of ['add_explicit_mod','add_enchant_mod'])if(r.actions[name]&&!c.mods.has(r.actions[name]))g.missing_mods.push({recipe:r.id,mod:r.actions[name]});
 }
 return {schema:'poe-recipe-coverage/1',contract:c.contract,complete:false,game_validated:false,
 bench:[...groups.values()].map(g=>({...g,masters:[...g.masters],bench_tiers:[...g.bench_tiers],count:g.recipes.length,unlock_source:null,conditions:'session.step checks class, unlock, mutable state, affix groups/slots/metamods or socket constraints'})),
 harvest:harvestRecipes().map(r=>({id:r.id,method:r.action.method,cost_known:r.cost!==null,evidence:r.evidence,unknown:r.unknown??[],conditions:'session.step; requires actual item, resources and state'})),
 provenance:c.lock.sources.filter(s=>s.file.endsWith('crafting_bench_options.json')),
 gaps:[{id:'bench_unlock',status:'unknown',request:'Recipe-ID keyed unlock location/quest evidence for 3.30; master and bench_tier are not unlock locations'}, {id:'harvest_swap_resources',status:'unknown',request:'3.30 evidence naming both Lifeforce types for each swap'}, {id:'handler_controls',status:'partial',request:'Per-family positive/negative item fixtures; handler presence is not exhaustive validation'}]};
}

export function planImprovements(scenario,{episodes=8,limit=10}={},c=loadCatalog()){
 const initial=createSession(c,scenario);if(!initial.initial.target)throw Error('Planning requires an explicit target condition');
 integer(limit,null,1,500);integer(episodes,null,1,128);
 const cls=baseOf(c,initial.item.base_id).item_class;
 const actions=[...[...c.recipes.values()].filter(r=>r.item_classes.includes(cls)).map(r=>({type:'bench',recipe:r.id})),...harvestRecipes().map(r=>r.action)];
 const accepted=[],rejected=new Map();
 // Every candidate is tested, even when output rows are bounded; never truncate silently.
 for(const action of actions){
  try{step(c,initial,action);}catch(e){rejected.set(e.message,(rejected.get(e.message)??0)+1);continue;}
  const estimate=estimateRoute({schema:'poe-craft-route/1',scenario,actions:[action]},{episodes},c);
  accepted.push({action,target_successes:estimate.target_successes,target_success_fraction:estimate.target_success_fraction,resources:estimate.resources,errors:estimate.errors,monetary:estimate.monetary,acquisition:'unknown',unlock:action.type==='bench'?'caller_asserted_or_assumed':null});
 }
 accepted.sort((a,b)=>b.target_successes-a.target_successes);
 return {schema:'poe-item-improvements/1',contract:c.contract,scope:'one_step_bench_and_harvest',initial_target_met:meets(c,initial,initial.initial.target),tested:actions.length,...windowRows(accepted,limit),rejected:[...rejected].map(([reason,count])=>({reason,count})),game_validated:false,
 limitations:['Seeded sample frequencies are not exact probabilities; ordering is exploratory','Unlocks are caller assertions; source/acquisition remains unknown','Resource budget enforced by existing engine; missing prices are not free','Multi-step recovery, retry and other crafting families omitted; no optimality claim']};
}
