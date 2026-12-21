// Rare item acquisition records and bounded rare variants (S3 entry).
// Operations come from the appraised delivered text against the pinned Craft Lab
// v2 pools. No probability, route cost or base-price multiplier is invented here:
// the record lists what a complete delivered quote must cover and exports a
// craftsim scenario that can be simulated separately.
import {appraiseItem} from './item-appraise.mjs';
import {flags} from './workspace.mjs';
import {readBuild} from './analysis-candidates.mjs';
import {loadCatalog} from '../experiments/craft-lab/v2/catalog.mjs';
import {emptyItem,itemTags,capacity} from '../experiments/craft-lab/v2/item.mjs';
import {currencyName} from '../experiments/craft-lab/v2/catalog.mjs';
import {tierInfo} from '../experiments/craft-lab/v2/draw.mjs';
import {renderRoll} from '../experiments/craft-lab/v2/export.mjs';
import {craftEstimate,compareCraftPolicies,priceAdapter,LIMITS} from './craft-estimate.mjs';
import {craftPricingOptions,craftPriceFor,modeIntervals} from './rare-craft-price.mjs';

let cached=null;const catalog=()=>cached??=loadCatalog();
let benchIds=null;const benchOnly=id=>(benchIds??=new Set([...catalog().recipes.values()].map(r=>r.actions?.add_explicit_mod).filter(Boolean))).has(id)||catalog().mods.get(id)?.domain==='crafted';
export const isRareText=text=>/^\s*Rarity:\s*RARE\s*$/im.test(text??'');
const OMITTED=['probabilistic craft route and its cost (item acquire --estimate: craft-lab-v2 estimate only)','market availability of the exact variant','influenced, fractured, synthesised and corrupted acquisition paths'];
// Highest item level of ordinary drops (level 83+ areas with bonus levels); no natural affix requires more.
export const DROP_ITEM_LEVEL_CAP=86;
const strip=line=>line.replace(/^(\{[^}]*\})+/,'').trim();

// Acquisition operations of one delivered rare item text.
const memo=new Map();const remember=(key,make)=>{if(memo.has(key))return structuredClone(memo.get(key));const v=make();if(memo.size>400)memo.delete(memo.keys().next().value);memo.set(key,v);return structuredClone(v);};
// Appraisal dominates the cost; identical texts recur across search states.
export function rareAcquisition(text,{slot=null}={}){return remember('a|'+slot+'|'+text,()=>acquisitionOf(text,slot));}
// Same record for a magic/normal item (flasks priced as a craft, user decision 09.12.2026). Not attached to manifest
// rows: those stay non-rare; the ledger's craft resolver builds it on demand.
export const isMagicOrNormalText=text=>/^\s*Rarity:\s*(MAGIC|NORMAL)\s*$/im.test(text??'');
export function magicAcquisition(text,{slot=null}={}){return remember('m|'+slot+'|'+text,()=>acquisitionOf(text,slot,true));}
function acquisitionOf(text,slot,magic=false){
 if(magic?!isMagicOrNormalText(text):!isRareText(text))return null;
 let a;try{a=appraiseItem(text,catalog());}catch(e){return {schema:'poe-rare-acquisition/1',slot,complete:false,reasons:['appraise_failed: '+e.message],operations:[],craftsim_scenario:null,probability:null,cost:null,omitted:OMITTED};}
 const reasons=[],structuralFailures=[];
 if(a.unmatched_mods.length)reasons.push('unmatched_explicit_lines');
 // PoB writes anoints as implicit lines; they are an operation, not an unknown implicit.
 if(a.unmatched_implicits.some(l=>!/^Allocates /.test(l)))reasons.push('unmatched_implicit_lines');
 for(const w of a.warnings)if(['not_in_base_pool','mod_above_item_level','too_many_prefixes','too_many_suffixes','ambiguous_mod_grouping','merged_lines_possible'].includes(w.code))reasons.push(w.code+(w.mod?':'+w.mod:''));
 if(a.item.influences.length)reasons.push('influenced_base');
 for(const f of ['Corrupted','Fractured Item','Synthesised Item','Mirrored'])if(a.item.flags.includes(f))reasons.push('flag:'+f);
 // 3.29: non-unique synthesised items cannot be obtained (Harvest synthesise removed; audit #30).
 if(a.item.flags.includes('Synthesised Item')&&a.item.rarity!=='unique')reasons.push('synthesised_unobtainable_3_29');
 // A line without the {crafted} marker matched to a bench/master-only mod (EinharMaster*, JunMaster*, ...)
 // outside the base pool is not a natural affix: the marker or the grouping is wrong, so the side/group
 // counts built on it are unknown, not a structural failure.
 const unmarked=a.mods.filter(m=>m.kind==='natural'&&!m.in_base_pool&&benchOnly(m.id));
 const natural=a.mods.filter(m=>m.kind==='natural'&&!unmarked.includes(m)),crafted=a.mods.filter(m=>m.kind==='crafted');
 for(const m of unmarked)reasons.push('natural_line_matched_bench_mod:'+m.id);
 const ambiguous=unmarked.length>0||a.warnings.some(w=>['ambiguous_mod_grouping','merged_lines_possible'].includes(w.code));
 if(!ambiguous){
  const modifiedCapacity=a.implicits.some(m=>catalog().mods.get(m.id)?.stats?.some(s=>['local_maximum_prefixes_allowed_+','local_maximum_suffixes_allowed_+'].includes(s.id)));
  // Appraisal applies an implicit affix-capacity change itself (capacity.modified_by_implicit): then too_many_* is judged.
  const capacityApplied=a.summary?.affixes?.capacity?.modified_by_implicit===true;
  for(const w of a.warnings)if(w.code==='mod_above_item_level'||((!modifiedCapacity||capacityApplied)&&['too_many_prefixes','too_many_suffixes'].includes(w.code)))structuralFailures.push(w.code);
  if(modifiedCapacity&&!capacityApplied)reasons.push('modified_affix_capacity_unverified');
  const groups=new Set();for(const m of a.mods)for(const g of m.groups??[]){if(groups.has(g))structuralFailures.push('affix_group_conflict:'+g);groups.add(g);}
  const multimod=crafted.some(m=>catalog().mods.get(m.id)?.stats?.some(s=>s.id==='item_generation_can_have_multiple_crafted_mods'));
  if(crafted.length>(multimod?3:1))structuralFailures.push('crafted_modifier_limit');
 }
 if(a.mods.some(m=>m.fractured)){reasons.push('fractured_mod_acquisition_unmodelled');if(a.item.influences.length)structuralFailures.push('fracture_influence_conflict');}
 const sourceFlags=new Map(text.split(/\r?\n/).map(l=>{const side=/\{(exarch|eater)\}/.exec(l)?.[1];return [strip(l.trim()),side];}));
 const eldritch=a.implicits.map(m=>({mod:m,side:m.lines.map(l=>sourceFlags.get(l)).find(Boolean)??({searing_exarch_implicit:'exarch',eater_of_worlds_implicit:'eater'}[m.generation_type])})).filter(m=>m.side);
 for(const side of ['exarch','eater'])if(eldritch.filter(m=>m.side===side).length>1)structuralFailures.push('duplicate_eldritch_side:'+side);
 const flaggedEldritch=/\{(?:exarch|eater)\}/.test(text);
 if(flaggedEldritch&&(a.item.influences.length||a.item.flags.includes('Synthesised Item')))structuralFailures.push('eldritch_influence_synthesis_conflict');
 if(eldritch.length&&(a.item.influences.length||a.item.flags.includes('Synthesised Item')))structuralFailures.push('eldritch_influence_synthesis_conflict');
 if(a.item.flags.includes('Synthesised Item')&&a.item.influences.length)structuralFailures.push('synthesis_influence_conflict');
 // Item level is a free parameter of acquisition: a missing "Item Level:" line (PoB item builder) blocks
 // structural legality only when some explicit modifier is not attainable at the highest drop item level.
 // Higher requirements (Maven elevated, level 87+) keep it unknown.
 const explicitLevel=Math.max(1,...a.mods.map(m=>m.required_level??1));
 if(a.item.item_level==null&&(explicitLevel>DROP_ITEM_LEVEL_CAP||a.mods.some(m=>m.required_level==null)))reasons.push('item_level_unknown');
 if(ambiguous)reasons.push('structural_grouping_unknown');
 reasons.push(...structuralFailures);
 const minLevel=Math.max(1,...natural.map(m=>m.required_level??1));
 const ops=[{op:'base',base:a.item.base,item_class:a.item.item_class,item_level_min:minLevel,item_level_text:a.item.item_level,...(a.item.item_level==null?{item_level_basis:'unknown_in_text; any item level from item_level_min to '+DROP_ITEM_LEVEL_CAP+' satisfies the explicit modifiers'}:{})}];
 for(const m of natural)ops.push({op:'natural_affix',mod:m.id,type:m.type,side:m.side,tier:m.tier,tier_count:m.tier_count,tier_scope:m.tier_scope,required_level:m.required_level,spawn_weight:m.spawn_weight,in_base_pool:m.in_base_pool,essence_only:m.essence_only,fractured:!!m.fractured});
 for(const m of crafted)ops.push({op:'bench_craft',mod:m.id,type:m.type,side:m.side});
 for(const m of unmarked)ops.push({op:'unmarked_bench_mod',mod:m.id,type:m.type,side:m.side});
 // The PoB line flag ({exarch}/{eater}) names the eldritch source even when the
 // same text also matches another implicit family.
 const flagged=new Map(text.replace(/\r/g,'').split('\n').map(l=>{const m=/^(?:\{[^}]*\})*?\{(exarch|eater)\}/.exec(l.trim());return m?[strip(l),'eldritch_'+m[1]]:null;}).filter(Boolean));
 for(const m of a.implicits){const source=m.from_base?'base':m.lines.map(l=>flagged.get(l)).find(Boolean)??{searing_exarch_implicit:'eldritch_exarch',eater_of_worlds_implicit:'eldritch_eater'}[m.generation_type]??'unverified';ops.push({op:'implicit',mod:m.id,source});if(source==='unverified')reasons.push('implicit_source_unverified:'+m.id);}
 for(const l of a.unmatched_implicits.filter(l=>/^Allocates /.test(l)))ops.push({op:'anoint',text:l});
 for(const e of a.enchants)ops.push({op:/^Allocates /.test(e)?'anoint':'enchant',text:e});
 if(a.item.sockets)ops.push({op:'sockets',sockets:a.item.sockets,links:Math.max(...a.item.sockets.split(' ').map(g=>g.split('-').length))});
 if(a.item.quality)ops.push({op:'quality',value:a.item.quality});
 const scenario=a.item.base&&natural.length?{item:{base:a.item.base,item_level:Math.max(minLevel,a.item.item_level??minLevel),rarity:'normal'},seed:1,budget:null,unlocked_recipes:'all_assumed',start_cost:null,
  target:{all:natural.filter(m=>m.tier!=null&&m.tier_scope==='base_ilvl').map(m=>({min_tier:[{type:m.type,tier:m.tier}]}))}}:null;
 // Route coverage is not structural legality. For example, a fractured item
 // with legal affixes can be purchased with recorded evidence even though our
 // normal-base craft simulation cannot acquire its fracture.
 const structuralUnknown=reasons.filter(r=>/^(unmatched_|not_in_base_pool|natural_line_matched_bench_mod|ambiguous_|merged_|implicit_source_unverified|item_level_unknown|modified_affix_capacity|structural_grouping)/.test(r));
 return {schema:'poe-rare-acquisition/1',slot,base:a.item.base,complete:!reasons.length,reasons,acquisition:{status:'unknown',reason:'independent delivered acquisition evidence required'},structural:{status:structuralFailures.length?'fail':structuralUnknown.length?'unknown':'pass',reasons:[...new Set([...structuralFailures,...structuralUnknown])],failures:[...new Set(structuralFailures)]},operations:ops,craftsim_scenario:scenario,probability:null,cost:null,
  cost_rule:'Only a dated local quote of this exact delivered variant prices it; the base price is not the item cost',omitted:OMITTED};
}

// Line-exact edits inside the explicit block of the original text keep sockets,
// implicits, anoint and unchanged mods byte-identical.
function explicitStart(lines){const i=lines.findIndex(l=>/^Implicits:\s*\d+/.test(l.trim()));return i<0?-1:i+1+Number(/\d+/.exec(lines[i])[0]);}
function editLines(text,from,to){
 const lines=text.replace(/\r\n?/g,'\n').split('\n'),start=explicitStart(lines);if(start<0)return null;
 const at=lines.findIndex((l,i)=>i>=start&&strip(l)===from[0]);
 if(at<0||from.some((f,k)=>strip(lines[at+k]??'')!==f))return null;
 lines.splice(at,from.length,...to);return lines.join('\n');
}
const maxRoll=mod=>mod.stats.map(s=>s.max);

// Two exact alternatives for one unambiguous pair of conflicting natural affixes.
// Unknown acquisition/implicit provenance stays unknown; no tier or item level is invented.
export function rareConflictDrops({text,slot}) {return remember('conflict|'+slot+'|'+text,()=>{
 const original=rareAcquisition(text,{slot}),failures=original?.structural?.failures??[];
 if(failures.length!==1||!failures[0].startsWith('affix_group_conflict:'))return [];
 const group=failures[0].slice('affix_group_conflict:'.length);
 let a;try{a=appraiseItem(text,catalog());}catch{return [];}
 if(a.unmatched_mods.length||a.warnings.some(w=>['ambiguous_mod_grouping','merged_lines_possible'].includes(w.code)))return [];
 const pair=a.mods.filter(m=>(m.groups??[]).includes(group));
 if(pair.length!==2||pair.some(m=>m.kind!=='natural'||m.fractured||!m.lines?.length))return [];
 return pair.flatMap(m=>{
  const next=editLines(text,m.lines,[]);if(!next)return [];
  const acquisition=rareAcquisition(next,{slot});
  if(acquisition?.structural?.status==='fail')return [];
  return [{slot,removed_mod:m.id,removed_lines:m.lines,changes:{replace_items:[{slot,text:next}]},acquisition}];
 });
});}

// Bounded neighbours of one rare: drop one natural affix, or move one affix a
// single tier down/up within the same base and item level. Every variant is
// re-appraised; inconsistent ones are rejected with a reason, not repaired.
// bench>0 additionally proposes up to `bench` neighbours that fill one open prefix or
// suffix with a bench craft (only when the item has no crafted mod yet); default 0 keeps
// the pool of existing callers unchanged.
export function rareVariants({text,slot,limit=6,offset=0,bench=0}){return remember(['v',slot,limit,offset,bench,text].join('|'),()=>variantsOf(text,slot,limit,offset,bench));}
function variantsOf(text,slot,limit,offset,benchLimit){
 const coverage={slot,considered:0,produced:0,rejected:[],omitted:[...(benchLimit?[]:['bench additions to open affixes']),'multimod and second bench crafts','influenced/eldritch implicit changes','base type changes']};
 if(!isRareText(text))return {variants:[],coverage:{...coverage,skipped:'not_rare'}};
 const cat=catalog();let a;
 try{a=appraiseItem(text,cat);}catch(e){return {variants:[],coverage:{...coverage,skipped:'appraise_failed'}};}
 if(a.unmatched_mods.length||a.item.influences.length)return {variants:[],coverage:{...coverage,skipped:a.unmatched_mods.length?'unmatched_explicit_lines':'influenced_base'}};
 const base=cat.bases.get(a.item.base_id);if(!base)return {variants:[],coverage:{...coverage,skipped:'base_not_craftable'}};
 const item=emptyItem(base,a.item.item_level??100);item.rarity='rare';const tags=itemTags(cat,item);
 const out=[];
 for(const m of a.mods.filter(m=>m.kind==='natural'&&m.lines?.length)){
  const key=String(slot).replace(/[^A-Za-z0-9]+/g,"");const tries=[{id:`rare-${key}-drop-${m.id}`,op:'drop',to:[]}];
  const mod=cat.mods.get(m.id),info=mod?tierInfo(cat,item,mod,tags):null;
  if(info?.tier!=null)for(const [op,t] of [['lower',info.tier+1],['raise',info.tier-1]]){const next=info.tiers[t-1];if(next)try{tries.push({id:`rare-${key}-${op}-${next.id}`,op,to:renderRoll(cat,{id:next.id,values:maxRoll(next)}),tier:t});}catch{}}
  for(const v of tries){
   coverage.considered++;
   const next=editLines(text,m.lines,v.to);
   if(!next){coverage.rejected.push({id:v.id,reason:'line_edit_failed'});continue;}
   const acq=rareAcquisition(next,{slot});
   if(!acq?.complete){coverage.rejected.push({id:v.id,reason:'acquisition_incomplete',details:acq?.reasons??[]});continue;}
   out.push({id:v.id,kind:'rare',resource:slot,operation:{op:v.op,mod:m.id,type:m.type,from_tier:m.tier,to_tier:v.op==='drop'?null:v.tier},changes:{replace_items:[{slot,text:next}]},acquisition:acq});
  }
 }
 // Spread the bounded pool over affixes and operations; offset rotates it
 // between search rounds so later rounds reach other neighbours.
 const mods=[...new Set(out.map(v=>v.operation.mod))],ops=['drop','raise','lower'];
 const rank=v=>{const i=(mods.indexOf(v.operation.mod)-offset%Math.max(1,mods.length)+mods.length)%mods.length;return [(ops.indexOf(v.operation.op)-i%3+3)%3,i];};
 const picked=[...out].sort((x,y)=>{const a=rank(x),b=rank(y);return a[0]-b[0]||a[1]-b[1];}).slice(0,limit);
 const benched=benchLimit?benchVariants(cat,a,base,item,text,slot,benchLimit,offset,coverage):[];
 coverage.produced=picked.length+benched.length;coverage.truncated=Math.max(0,out.length-picked.length);
 return {variants:[...picked,...benched],coverage};
}

// One bench craft into an open affix: highest bench tier per mod type of the item class,
// skipping families already on the item. The line is appended to the explicit block and
// the whole text is re-appraised like the other neighbours.
function benchVariants(cat,a,base,item,text,slot,limit,offset,coverage){
 const mods=a.mods.map(m=>cat.mods.get(m.id)).filter(Boolean);
 if(a.mods.some(m=>m.kind==='crafted')){coverage.bench={skipped:'crafted_mod_present'};return [];}
 const cap=capacity(cat,item),open={prefix:cap.prefix-mods.filter(m=>m.generation_type==='prefix').length,suffix:cap.suffix-mods.filter(m=>m.generation_type==='suffix').length};
 if(open.prefix<=0&&open.suffix<=0){coverage.bench={skipped:'no_open_affix',open};return [];}
 const groups=new Set(mods.flatMap(m=>m.groups??[])),types=new Set(mods.map(m=>m.type)),best=new Map();
 for(const recipe of cat.recipes.values()){
  const id=recipe.actions?.add_explicit_mod,mod=id&&cat.mods.get(id);
  // Meta crafts (prefixes/suffixes cannot be changed, multimod, cannot roll ...) change crafting, not stats.
  if(!mod||/^ItemGeneration/.test(mod.type)||!recipe.item_classes.includes(base.item_class)||open[mod.generation_type]<=0)continue;
  if(types.has(mod.type)||(mod.groups??[]).some(g=>groups.has(g))||(mod.required_level??1)>(item.item_level??100))continue;
  const key=mod.generation_type+'|'+mod.type,cur=best.get(key);
  if(!cur||(mod.required_level??0)>(cur.mod.required_level??0)||((mod.required_level??0)===(cur.mod.required_level??0)&&recipe.id<cur.recipe.id))best.set(key,{mod,recipe});
 }
 const rows=[...best.entries()].sort((x,y)=>x[0]<y[0]?-1:1).map(([,v])=>v);
 coverage.bench={open,candidates:rows.length,limit};
 const lines=text.replace(/\r\n?/g,'\n').split('\n'),start=explicitStart(lines);
 if(start<0){coverage.bench.skipped='no_explicit_block';return [];}
 let end=start;while(end<lines.length&&lines[end].trim())end++;
 const key=String(slot).replace(/[^A-Za-z0-9]+/g,''),out=[];
 for(let k=0;k<rows.length&&out.length<limit;k++){
  const {mod,recipe}=rows[(k+offset)%rows.length],id=`rare-${key}-bench-${mod.id}`;coverage.considered++;
  let add;try{add=renderRoll(cat,{id:mod.id,values:maxRoll(mod)}).map(l=>'{crafted}'+l);}catch{coverage.rejected.push({id,reason:'render_failed'});continue;}
  const next=[...lines.slice(0,end),...add,...lines.slice(end)].join('\n'),acq=rareAcquisition(next,{slot});
  if(!acq?.complete||!acq.operations.some(o=>o.op==='bench_craft'&&o.mod===mod.id)){coverage.rejected.push({id,reason:'acquisition_incomplete',details:acq?.reasons??[]});continue;}
  const cost=Object.fromEntries(Object.entries(recipe.cost).map(([c,n])=>[currencyName(cat,c),n]));
  out.push({id,kind:'rare',resource:slot,operation:{op:'bench',mod:mod.id,type:mod.type,side:mod.generation_type,recipe:{id:recipe.id,master:recipe.master??null,bench_tier:recipe.bench_tier??null,cost},cost_class:'exact_recipe_currency'},changes:{replace_items:[{slot,text:next}]},acquisition:acq});
 }
 return out;
}

// Multi-change rare proposals: one neighbour from each of two different slots in one
// change set. Per slot pair the k-th neighbours are paired (k < max length, cycling the
// shorter list); pairs are interleaved round-robin and bounded by limit. Each part keeps its
// own re-appraised acquisition; the composite is priced only by quotes of both variants.
// Callers may pass the result to design-search packages() as ordinary proposals.
export function rarePackages(groups,{limit=4}={}){
 const lists=groups.filter(g=>g?.variants?.length),pairs=[];
 for(let i=0;i<lists.length;i++)for(let j=i+1;j<lists.length;j++){
  const A=lists[i],B=lists[j];if(A.slot===B.slot)continue;
  const n=Math.max(A.variants.length,B.variants.length);
  pairs.push(Array.from({length:n},(_,k)=>[A.variants[k%A.variants.length],B.variants[k%B.variants.length]]));
 }
 const out=[],seen=new Set();
 for(let k=0;out.length<limit&&pairs.some(p=>k<p.length);k++)for(const p of pairs){
  if(out.length>=limit||k>=p.length)continue;
  const [x,y]=p[k],id='rare-pkg-'+x.id+'+'+y.id;if(seen.has(id))continue;seen.add(id);
  out.push({id,kind:'rare',package:true,resource:[x.resource,y.resource],operation:{op:'package',parts:[x,y].map(v=>({slot:v.resource,...v.operation}))},
   changes:{replace_items:[...x.changes.replace_items,...y.changes.replace_items]},acquisition:{[x.resource]:x.acquisition,[y.resource]:y.acquisition}});
 }
 return out;
}

const ACQ_USAGE='item acquire --xml build.xml [--slot Slot] [--variants N] [--bench N] [--packages N] [--estimate [--episodes N] [--seed S] [--max-steps N] [--policy alch_chaos|auto] [--convert]] [--craft-price [--routes alch_chaos|basic|full] [--mode craft|buy] [--colours exact|any] [--k-low X --k-high Y --k-source text]]';
export const acquireHelp={
 [ACQ_USAGE]:'Rare acquisition records of the active kit (operations, tiers, eldritch sources, anoint, sockets) with a craftsim scenario seed; --variants drop/lower/raise neighbours, --bench open-affix bench neighbours, --packages two-slot rare packages; --estimate (--policy auto compares Chaos spam with essence routes on the same seed and episodes; best only when all routes have local Chaos prices) runs the craft-lab-v2 Monte Carlo on the scenario (cost class estimated/unknown, craftsim currency counts; --convert adds Chaos only from exact dated local Currency quotes); --craft-price prices the rare from its craft (cost_class craft_estimated: base + p90 spend per success of the best route with fresh local Currency, else unknown with a reason; craft and buy intervals, k assumed unless given; never a quote)'
};
const intOpt=(v,d,lo,hi,name)=>{const n=v==null?d:Number(v);if(!Number.isInteger(n)||n<lo||n>hi)throw Error('--'+name+' must be '+lo+'..'+hi);return n;};
export async function acquireCommand(args){
 const {options}=flags(args,['xml','slot','variants','bench','packages','episodes','seed','max-steps','policy','routes','mode','k-low','k-high','k-source','colours'],['estimate','convert','craft-price']);
 if(!options.xml)throw Error(ACQ_USAGE);
 const n=intOpt(options.variants,0,0,12,'variants'),bench=intOpt(options.bench,0,0,6,'bench'),pk=intOpt(options.packages,0,0,12,'packages');
 const est=options.estimate?{episodes:intOpt(options.episodes,40,LIMITS.episodes[0],LIMITS.episodes[1],'episodes'),seed:intOpt(options.seed,1,0,0xffffffff,'seed'),
  max_steps:intOpt(options['max-steps'],50,LIMITS.max_steps[0],LIMITS.max_steps[1],'max-steps'),policy:options.policy??null}:null;
 if(!est&&(options.policy||options.convert||(!options['craft-price']&&(options.episodes||options.seed||options['max-steps']))))throw Error('--episodes/--seed/--max-steps/--policy/--convert need --estimate');
 if(!options['craft-price']&&(options.routes||options.mode||options.colours||options['k-low']||options['k-high']||options['k-source']))throw Error('--routes/--mode/--colours/--k-* need --craft-price');
 const kGiven=options['k-low']!=null||options['k-high']!=null||options['k-source']!=null;
 const cp=options['craft-price']?craftPricingOptions({acquisition_mode:options.mode??null,craft_pricing:{routes:options.routes??'basic',colours:options.colours??'exact',episodes:intOpt(options.episodes,40,LIMITS.episodes[0],LIMITS.episodes[1],'episodes'),seed:intOpt(options.seed,1,0,0xffffffff,'seed'),max_steps:intOpt(options['max-steps'],50,LIMITS.max_steps[0],LIMITS.max_steps[1],'max-steps'),...(kGiven?{k:{low:Number(options['k-low']),high:Number(options['k-high']),source:options['k-source']??''}}:{})}}):null;
 const prices=(est&&options.convert)||cp?await priceAdapter():null;
 const rows=[...readBuild(options.xml).slots].filter(([slot,text])=>isRareText(text)&&(!options.slot||slot===options.slot));
 try{
  const items=rows.map(([slot,text])=>{
   const v=n||bench||pk?rareVariants({text,slot,limit:Math.max(n,pk?2:0),bench}):null,acquisition=rareAcquisition(text,{slot});
   return {slot,acquisition,...(v?{variants:v.variants.map(x=>({id:x.id,operation:x.operation,text:x.changes.replace_items[0].text})),coverage:v.coverage,_v:v.variants}:{}),
    ...(est?(est.policy==='auto'?{craft_routes:compareCraftPolicies(acquisition,{episodes:est.episodes,seed:est.seed,max_steps:est.max_steps,prices:options.convert?prices:null})}:{craft_estimate:craftEstimate(acquisition,{...est,prices:options.convert?prices:null})}):{}),
    ...(cp?{craft_price:(p=>({...p,modes:modeIntervals(p,cp.k)}))(craftPriceFor(cp,prices)(acquisition))}:{})};
  });
  const packages=pk?rarePackages(items.map(i=>({slot:i.slot,variants:i._v??[]})),{limit:pk}).map(p=>({id:p.id,operation:p.operation,slots:p.resource})):undefined;
  for(const i of items)delete i._v;
  return {schema:'poe-rare-acquisition-list/1',items,...(packages?{packages}:{}),
   ...(est?{estimate:{...est,convert:!!options.convert,prices:options.convert?(prices?{platform:prices.platform,league:prices.league}:'unavailable'):null}}:{}),
   ...(cp?{craft_pricing:{mode:cp.mode,k:cp.k,routes:cp.routes,prices:prices?{platform:prices.platform,league:prices.league,snapshots:prices.key}:'unavailable'}}:{}),
   limitations:['Operations of the delivered text; craft_estimate is a craft-lab-v2 model estimate (game_validated false), never an exact price or budget verdict','Prices of delivered items come only from dated local quotes of the exact variant']};
 }finally{prices?.close?.();}
}
