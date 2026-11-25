// Rare item acquisition records and bounded rare variants (S3 entry).
// Operations come from the appraised delivered text against the pinned Craft Lab
// v2 pools. No probability, route cost or base-price multiplier is invented here:
// the record lists what a complete delivered quote must cover and exports a
// craftsim scenario that can be simulated separately.
import {appraiseItem} from './item-appraise.mjs';
import {flags} from './workspace.mjs';
import {readBuild} from './analysis-candidates.mjs';
import {loadCatalog} from '../experiments/craft-lab/v2/catalog.mjs';
import {emptyItem,itemTags} from '../experiments/craft-lab/v2/item.mjs';
import {tierInfo} from '../experiments/craft-lab/v2/draw.mjs';
import {renderRoll} from '../experiments/craft-lab/v2/export.mjs';

let cached=null;const catalog=()=>cached??=loadCatalog();
export const isRareText=text=>/^\s*Rarity:\s*RARE\s*$/im.test(text??'');
const OMITTED=['probabilistic craft route and its cost (simulate the scenario with craftsim)','market availability of the exact variant','influenced, fractured, synthesised and corrupted acquisition paths'];
const strip=line=>line.replace(/^(\{[^}]*\})+/,'').trim();

// Acquisition operations of one delivered rare item text.
const memo=new Map();const remember=(key,make)=>{if(memo.has(key))return structuredClone(memo.get(key));const v=make();if(memo.size>400)memo.delete(memo.keys().next().value);memo.set(key,v);return structuredClone(v);};
// Appraisal dominates the cost; identical texts recur across search states.
export function rareAcquisition(text,{slot=null}={}){return remember('a|'+slot+'|'+text,()=>acquisitionOf(text,slot));}
function acquisitionOf(text,slot){
 if(!isRareText(text))return null;
 let a;try{a=appraiseItem(text,catalog());}catch(e){return {schema:'poe-rare-acquisition/1',slot,complete:false,reasons:['appraise_failed: '+e.message],operations:[],craftsim_scenario:null,probability:null,cost:null,omitted:OMITTED};}
 const reasons=[];
 if(a.unmatched_mods.length)reasons.push('unmatched_explicit_lines');
 // PoB writes anoints as implicit lines; they are an operation, not an unknown implicit.
 if(a.unmatched_implicits.some(l=>!/^Allocates /.test(l)))reasons.push('unmatched_implicit_lines');
 for(const w of a.warnings)if(['not_in_base_pool','mod_above_item_level','too_many_prefixes','too_many_suffixes','ambiguous_mod_grouping','merged_lines_possible'].includes(w.code))reasons.push(w.code+(w.mod?':'+w.mod:''));
 if(a.item.influences.length)reasons.push('influenced_base');
 for(const f of ['Corrupted','Fractured Item','Synthesised Item','Mirrored'])if(a.item.flags.includes(f))reasons.push('flag:'+f);
 const natural=a.mods.filter(m=>m.kind==='natural'),crafted=a.mods.filter(m=>m.kind==='crafted');
 const minLevel=Math.max(1,...natural.map(m=>m.required_level??1));
 const ops=[{op:'base',base:a.item.base,item_class:a.item.item_class,item_level_min:minLevel,item_level_text:a.item.item_level}];
 for(const m of natural)ops.push({op:'natural_affix',mod:m.id,type:m.type,side:m.side,tier:m.tier,tier_count:m.tier_count,tier_scope:m.tier_scope,required_level:m.required_level,spawn_weight:m.spawn_weight,in_base_pool:m.in_base_pool,essence_only:m.essence_only});
 for(const m of crafted)ops.push({op:'bench_craft',mod:m.id,type:m.type,side:m.side});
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
 return {schema:'poe-rare-acquisition/1',slot,base:a.item.base,complete:!reasons.length,reasons,operations:ops,craftsim_scenario:scenario,probability:null,cost:null,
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

// Bounded neighbours of one rare: drop one natural affix, or move one affix a
// single tier down/up within the same base and item level. Every variant is
// re-appraised; inconsistent ones are rejected with a reason, not repaired.
export function rareVariants({text,slot,limit=6,offset=0}){return remember(['v',slot,limit,offset,text].join('|'),()=>variantsOf(text,slot,limit,offset));}
function variantsOf(text,slot,limit,offset){
 const coverage={slot,considered:0,produced:0,rejected:[],omitted:['bench additions to open affixes','influenced/eldritch implicit changes','base type changes']};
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
 coverage.produced=picked.length;coverage.truncated=Math.max(0,out.length-picked.length);
 return {variants:picked,coverage};
}

export const acquireHelp={
 'item acquire --xml build.xml [--slot Slot] [--variants N]':'Rare acquisition records of the active kit (operations, tiers, eldritch sources, anoint, sockets) with a craftsim scenario seed and bounded drop/lower/raise neighbours; no probabilities or prices'
};
export function acquireCommand(args){
 const {options}=flags(args,['xml','slot','variants'],[]);
 if(!options.xml)throw Error('item acquire --xml build.xml [--slot Slot] [--variants N]');
 const n=options.variants==null?0:Number(options.variants);if(!Number.isInteger(n)||n<0||n>12)throw Error('--variants must be 0..12');
 const rows=[...readBuild(options.xml).slots].filter(([slot,text])=>isRareText(text)&&(!options.slot||slot===options.slot));
 return {schema:'poe-rare-acquisition-list/1',items:rows.map(([slot,text])=>{const v=n?rareVariants({text,slot,limit:n}):null;return {slot,acquisition:rareAcquisition(text,{slot}),...(v?{variants:v.variants.map(x=>({id:x.id,operation:x.operation,text:x.changes.replace_items[0].text})),coverage:v.coverage}:{})};}),
  limitations:['Operations of the delivered text only; route probability and cost are not modelled','Prices come only from dated local quotes of the exact variant']};
}
