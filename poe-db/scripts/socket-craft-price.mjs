// Socket count, links, exact colours and armour/weapon quality of a delivered rare priced from the pinned
// craft-lab v2 rules (wave 1 B). Sits next to rare-craft-price.mjs: the affix route prices the modifiers, this
// module prices the socket/quality finish the affix simulation does not touch.
//
// Model (craft-lab v2 sockets.mjs/rules.mjs, 3.29-3.30):
//   count  - bench "change_socket_count" (fixed Jeweller cost), Jeweller spam (item-level gate) or Omen of the
//            Jeweller + one Jeweller for the class maximum; requirement is "at least n sockets".
//   links  - bench "link_sockets" k (links the first k sockets; fits one linked group plus singles), Fusing spam
//            (fitted layout weights; the drawn layout must dominate the target groups) or Omen of Connections
//            + one Fusing for a single full group.
//   colours- since 3.29 any gem fits any socket; a matching colour adds +10% gem quality and PoB 2.68.1 models it
//            (CalcSetup MatchingSocketQualityBonus). Exact colours therefore belong to the delivered variant, but a
//            build may not need them: colour cost enters only the upper bound (high/mean), never the lower bound.
//            Chromatic spam or bench ">= k non-white" (5/20/75 Chromatic) with exact per-socket probabilities.
//   quality- Armourer's Scrap / Blacksmith's Whetstone spam (quality.gain by item level); jewellery catalysts
//            and other quality are not modelled.
// Upper bound = sum of per-component p90 (>= p90 of the sum); lower bound = sum of p10 without colours.
// Every price is a fresh exact Currency quote; a component without one stays unknown (never zero).
import {loadCatalog,baseOf} from '../experiments/craft-lab/v2/catalog.mjs';
import {maxSockets,colourWeights,nonWhiteChance,jewellerCount,fusingLinks,qualityGain} from '../experiments/craft-lab/v2/sockets.mjs';
import {ruleValue} from '../experiments/craft-lab/v2/rules.mjs';
import {toChaos} from './craft-estimate.mjs';

export const SCHEMA='poe-socket-craft-price/1';
const round2=x=>Math.round(x*100)/100;
let cached=null;const catalog=()=>cached??=loadCatalog();
const quantile=(sorted,q)=>sorted.length?sorted[Math.min(sorted.length-1,Math.max(0,Math.ceil(sorted.length*q)-1))]:null;
function rngOf(seed){let a=seed>>>0;const next=()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};return {int:n=>Math.floor(next()*n)};}

// "R-G-B B" -> [{colours:['R','G','B']},{colours:['B']}]
export function parseSockets(text){
 const groups=String(text??'').trim().split(/\s+/).filter(Boolean).map(g=>({colours:g.split('-').map(c=>c.toUpperCase())}));
 const all=groups.flatMap(g=>g.colours);
 if(!all.length||all.some(c=>!['R','G','B','W','A','D'].includes(c)))return null;
 return {groups,count:all.length,layout:groups.map(g=>g.colours.length)};
}
// A drawn link layout serves the target when every target group >= 2 gets its own drawn group of at least its size.
export function dominates(drawn,target){
 const need=target.filter(n=>n>=2).sort((a,b)=>b-a),have=drawn.filter(n=>n>=2).sort((a,b)=>b-a);
 return need.length<=have.length&&need.every((n,i)=>have[i]>=n);
}
const bench=(action,value)=>[...catalog().recipes.values()].find(r=>r.actions?.[action]===value)??null;
const benchCost=recipe=>{const out={};for(const [id,n] of Object.entries(recipe.cost))out[catalog().allBases.get(id)?.name??id]=n;return out;};
// Fresh exact Chaos value of each currency an option spends; null names the missing one.
function units(names,prices){
 const out={},dates=new Set();
 for(const name of names){
  if(name==='Chaos Orb'){out[name]=1;continue;}
  const c=toChaos({[name]:1},prices);
  if(!Number.isFinite(c.chaos))return {missing:name,reason:c.reason??'currency_price_unknown'};
  out[name]=c.chaos;for(const d of c.dates??[])dates.add(d);
 }
 return {unit:out,dates:[...dates]};
}
// Option rows: samples of currency counts per attempt series, or a closed form {quantiles of uses, per use cost}.
function priceSamples(id,samples,prices,extra={}){
 const names=[...new Set(samples.flatMap(s=>Object.keys(s)))];
 const u=units(names,prices);
 if(u.missing)return {option:id,status:'unknown',reason:u.reason,missing:u.missing,...extra};
 const cost=samples.map(s=>Object.entries(s).reduce((a,[n,k])=>a+k*u.unit[n],0)).sort((a,b)=>a-b);
 const mean=cost.reduce((a,b)=>a+b,0)/cost.length;
 return {option:id,status:'estimated',chaos:{p10:round2(quantile(cost,0.1)),p50:round2(quantile(cost,0.5)),p90:round2(quantile(cost,0.9)),mean:round2(mean)},
  currency_mean:Object.fromEntries(names.map(n=>[n,round2(samples.reduce((a,s)=>a+(s[n]??0),0)/samples.length)])),price_dates:u.dates,samples:samples.length,...extra};
}
// Uses until success: U = 0 with p0 (already right), else geometric with p per use.
export function geometricUses(p,p0=0){
 if(!(p>0))return null;
 const q=x=>p0>=x?0:p>=1?1:Math.ceil(Math.log((1-x)/(1-p0))/Math.log(1-p));
 return {p10:q(0.1),p50:q(0.5),p90:q(0.9),mean:(1-p0)/p};
}
function priceUses(id,uses,perUse,prices,extra={}){
 const u=units(Object.keys(perUse),prices);
 if(u.missing)return {option:id,status:'unknown',reason:u.reason,missing:u.missing,...extra};
 const each=Object.entries(perUse).reduce((a,[n,k])=>a+k*u.unit[n],0);
 return {option:id,status:'estimated',uses,chaos:{p10:round2(uses.p10*each),p50:round2(uses.p50*each),p90:round2(uses.p90*each),mean:round2(uses.mean*each)},per_use:perUse,price_dates:u.dates,...extra};
}
const best=options=>{const ok=options.filter(o=>o.status==='estimated').sort((a,b)=>a.chaos.p90-b.chaos.p90||a.chaos.mean-b.chaos.mean);return ok[0]??null;};
const zero={p10:0,p50:0,p90:0,mean:0};
function component(name,options,{required=true,note=null}={}){
 if(!required)return {component:name,status:'not_required',chaos:zero,options:[],note};
 const b=best(options);
 if(!b)return {component:name,status:'unknown',reason:options.map(o=>o.reason).filter(Boolean)[0]??'no_option',chaos:null,options,note};
 return {component:name,status:'estimated',selected:b.option,chaos:b.chaos,options,note};
}

// ---------- socket count ----------
function countComponent(cat,item,target,{prices,samples,seed}){
 const max=maxSockets(cat,item,{ignoreLevel:true}),levelMax=maxSockets(cat,item);
 if(target>max)return {component:'count',status:'not_estimable',reason:'more_sockets_than_class_allows',chaos:null,options:[]};
 const startSamples=n=>{const rng=rngOf(seed),out=[];for(let i=0;i<n;i++)out.push(jewellerCount(cat,{...item,sockets:{colours:['W'],links:[1]}},rng,{exclude:false}));return out;};
 const starts=startSamples(samples),already=starts.filter(n=>n>=target).length/starts.length;
 if(already>=1)return component('count',[],{required:false,note:'every drop of this base has at least the target sockets'});
 const options=[];
 const recipe=bench('change_socket_count',target);
 if(recipe){const c=benchCost(recipe);options.push(priceSamples('bench:'+target+'_sockets',starts.map(n=>n>=target?{}:c),prices,{recipe:recipe.id}));}
 if(target<=levelMax){
  const rng=rngOf(seed^0x5eed),rows=starts.map(n0=>{let n=n0,k=0;const it={...item,sockets:{colours:Array(n).fill('W'),links:[n]}};while(n<target&&k<20000){n=jewellerCount(cat,{...it,sockets:{colours:Array(n).fill('W'),links:[n]}},rng);k++;}return k?{"Jeweller's Orb":k}:{};});
  options.push(priceSamples('jeweller_spam',rows,prices));
  if(target===levelMax)options.push(priceSamples('omen_of_the_jeweller',starts.map(n=>n>=target?{}:{'Omen of the Jeweller':1,"Jeweller's Orb":1}),prices));
 }else options.push({option:'jeweller_spam',status:'not_applicable',reason:'item_level_below_socket_gate'});
 return component('count',options);
}
// ---------- links ----------
function linkComponent(target,layout,{prices,samples,seed}){
 const groups=layout.filter(n=>n>=2);
 if(!groups.length)return component('links',[],{required:false,note:'no linked group required'});
 const rng=rngOf(seed^0x11ab),starts=[];for(let i=0;i<samples;i++)starts.push(fusingLinks(target,rng));
 const options=[];
 if(groups.length===1){
  const recipe=bench('link_sockets',groups[0]);
  if(recipe){const c=benchCost(recipe);options.push(priceSamples('bench:'+groups[0]+'_links',starts.map(l=>dominates(l,layout)?{}:c),prices,{recipe:recipe.id}));}
  if(groups[0]===target)options.push(priceSamples('omen_of_connections',starts.map(l=>dominates(l,layout)?{}:{'Omen of Connections':1,'Orb of Fusing':1}),prices));
 }
 const rows=starts.map(l0=>{let l=l0,k=0;while(!dominates(l,layout)&&k<50000){const before=l.join(',');do l=fusingLinks(target,rng);while(l.join(',')===before);k++;}return k?{'Orb of Fusing':k}:{};});
 options.push(priceSamples('fusing_spam',rows,prices,{note:'fitted 3.29 weights at 20% quality (rule sockets.fusing)'}));
 return component('links',options);
}
// ---------- colours ----------
// Per-socket chromatic draw: white with 1-p, colour c with p*w_c; when every gem socket comes out white the first one
// is recoloured by the weights (rule sockets.chromatic). Requirement per target group: at least r_c sockets of colour c.
export function colourSuccess(groups,p,w){
 const need=groups.map(g=>({R:0,G:0,B:0,...Object.fromEntries(['R','G','B'].map(c=>[c,g.colours.filter(x=>x===c).length]))}));
 const tot=w.R+w.G+w.B,q={W:1-p,R:p*w.R/tot,G:p*w.G/tot,B:p*w.B/tot};
 const groupP=(size,r)=>{ // DP over sockets with capped counts
  let dist=new Map([['0,0,0',1]]);
  for(let i=0;i<size;i++){const next=new Map();for(const [k,v] of dist){const [a,b,c]=k.split(',').map(Number);
   for(const [col,pc] of Object.entries(q)){if(!pc)continue;const s=[Math.min(r.R,a+(col==='R')),Math.min(r.G,b+(col==='G')),Math.min(r.B,c+(col==='B'))].join(',');next.set(s,(next.get(s)??0)+v*pc);}}dist=next;}
  return dist.get([r.R,r.G,r.B].join(','))??0;};
 let P=groups.reduce((a,g,i)=>a*groupP(g.colours.length,need[i]),1);
 const N=groups.reduce((a,g)=>a+g.colours.length,0),m=need.reduce((a,r)=>a+r.R+r.G+r.B,0),allWhite=Math.pow(1-p,N);
 if(m===0)return 1;
 if(m===1){const i=need.findIndex(r=>r.R+r.G+r.B===1),col=['R','G','B'].find(c=>need[i][c]===1);P+=i===0?allWhite*w[col]/tot:0;}
 return Math.min(1,Math.max(0,P));
}
function atLeastNonWhite(N,p,k){ // P(non-white count >= k) with the all-white fix-up (all white -> one coloured)
 let s=0;const C=(n,r)=>{let x=1;for(let i=1;i<=r;i++)x=x*(n-r+i)/i;return x;};
 for(let j=Math.max(k,0);j<=N;j++)s+=C(N,j)*Math.pow(p,j)*Math.pow(1-p,N-j);
 if(k<=1)s+=Math.pow(1-p,N);
 return Math.min(1,s);
}
function colourComponent(cat,item,parsed,{prices}){
 const N=parsed.count,m=parsed.groups.reduce((a,g)=>a+g.colours.filter(c=>['R','G','B'].includes(c)).length,0);
 if(!m)return component('colours',[],{required:false,note:'no coloured socket in the delivered variant'});
 const p=nonWhiteChance(item),w=colourWeights(cat,item),P=colourSuccess(parsed.groups,p,w);
 const options=[];
 if(P>0){
  options.push(priceUses('chromatic_spam',geometricUses(P),{'Chromatic Orb':1},prices,{success_per_use:P}));
  for(const k of [2,3,4]){const recipe=bench('color_sockets','N'.repeat(k));if(!recipe||k>m||k>N)continue;
   const pk=P/atLeastNonWhite(N,p,k);options.push(priceUses('bench:'+k+'_non_white',geometricUses(Math.min(1,pk)),benchCost(recipe),prices,{success_per_use:Math.min(1,pk),recipe:recipe.id}));}
 }
 const c=component('colours',options,{note:'exact delivered colours; since 3.29 only the +10% matching quality depends on them, so they enter the upper bound only'});
 return {...c,non_white_chance:round2(p),colour_weights:Object.fromEntries(Object.entries(w).map(([k,v])=>[k,round2(v)])),success_per_chromatic:P,
  approximations:['chromatic "differs from current colours" condition ignored (slightly more uses)','starting colours counted as not matching (upper side)']};
}
// ---------- quality ----------
function qualityComponent(cat,item,value,{prices,samples,seed}){
 if(!(value>0))return component('quality',[],{required:false});
 const base=baseOf(cat,item.base_id),cls=base.tags.includes('weapon')?'weapon':base.tags.includes('armour')?'armour':null;
 if(!cls)return {component:'quality',status:'not_modelled',reason:'quality_type_or_class_not_modelled',chaos:null,options:[]};
 const name=cls==='weapon'?"Blacksmith's Whetstone":"Armourer's Scrap",rng=rngOf(seed^0x9a11),target=Math.min(20,value),rows=[];
 for(let i=0;i<samples;i++){const it={item_level:item.item_level,quality:0};let k=0;while(it.quality<target&&k<1000){it.quality=Math.min(20,it.quality+qualityGain(it,rng));k++;}rows.push({[name]:k});}
 return component('quality',[priceSamples(name==="Armourer's Scrap"?'armourers_scrap':'whetstone',rows,prices)]);
}

// socketCraftPrice({sockets, base, item_level, quality}, {prices, samples, seed})
// -> {status: estimated|unknown|not_estimable, total:{low,mean,high}, complete, components, missing}
// colours: 'exact' (default; the delivered variant, colours in the upper bound) or 'any' (request accepts sockets of any
// colour: the matching-colour gem quality of the PoB variant may be lost; recorded as variant_difference).
export const COLOUR_POLICIES=Object.freeze(['exact','any']);
export function socketCraftPrice({sockets=null,base,item_level,quality=0},{prices=null,samples=2000,seed=1,colours='exact'}={}){
 if(!COLOUR_POLICIES.includes(colours))throw Error('colours must be '+COLOUR_POLICIES.join('|'));
 const head={schema:SCHEMA,model:'craft-lab-v2 sockets/quality rules',game_validated:false,sockets,base,item_level,quality,colour_policy:colours};
 const cat=catalog();let b;try{b=baseOf(cat,base);}catch(e){return {...head,status:'not_estimable',reason:'base_not_in_catalog',complete:false,missing:['sockets','quality'].filter((_,i)=>i?quality>0:!!sockets)};}
 const parsed=sockets?parseSockets(sockets):null;
 if(sockets&&!parsed)return {...head,status:'not_estimable',reason:'socket_text_unparsed',complete:false,missing:['sockets']};
 if(parsed?.groups.some(g=>g.colours.some(c=>['A','D'].includes(c))))return {...head,status:'not_estimable',reason:'abyssal_or_delve_socket_not_modelled',complete:false,missing:['sockets']};
 const item={base_id:b.id,item_level:Math.max(1,item_level??1),quality:0,implicits:[],sockets:{colours:['W'],links:[1]}};
 const comps=[];
 if(parsed){
  comps.push(countComponent(cat,item,parsed.count,{prices,samples,seed}));
  comps.push(linkComponent(parsed.count,parsed.layout,{prices,samples,seed}));
 }
 const q=qualityComponent(cat,item,quality,{prices,samples,seed});comps.push(q);
 // Quality is applied first: the chromatic non-white chance grows with quality only when the quality is modelled.
 const coloured=parsed?.groups.some(g=>g.colours.some(c=>['R','G','B'].includes(c)));
 if(parsed&&colours==='any'&&coloured)comps.push({...component('colours',[],{required:false,note:'request accepts any socket colours'}),variant_difference:'socket_colours: matching-colour gem quality (+10%, PoB-modelled) of the delivered variant is not guaranteed'});
 else if(parsed)comps.push(colourComponent(cat,{...item,quality:q.status==='estimated'?Math.min(20,quality):0},parsed,{prices}));
 const bad=comps.filter(c=>!['estimated','not_required'].includes(c.status));
 const sum=(key,list)=>round2(list.reduce((a,c)=>a+(c.chaos?.[key]??0),0));
 const known=comps.filter(c=>['estimated','not_required'].includes(c.status)),lowParts=known.filter(c=>c.component!=='colours');
 const missing=bad.map(c=>c.component==='quality'?'quality':'sockets');
 return {...head,status:bad.length?(known.some(c=>c.status==='estimated')?'partial':'unknown'):'estimated',
  reason:bad.length?bad.map(c=>c.component+':'+(c.reason??c.status)).join(','):null,
  total:{low:sum('p10',lowParts),mean:sum('mean',known),high:sum('p90',known),high_without_colours:sum('p90',lowParts),low_excludes:['colours'],note:'high = sum of component p90 (>= p90 of the sum); low = sum of p10 without colours'},
  complete:!bad.length,missing:[...new Set(missing)],variant_difference:comps.map(c=>c.variant_difference).filter(Boolean),components:comps,
  price_dates:[...new Set(comps.flatMap(c=>(c.options??[]).find(o=>o.option===c.selected)?.price_dates??[]))].sort()};
}
