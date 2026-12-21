import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSockets,dominates,geometricUses,colourSuccess,socketCraftPrice} from '../scripts/socket-craft-price.mjs';
import {rareCraftPrice} from '../scripts/rare-craft-price.mjs';
import {rareAcquisition} from '../scripts/design-acquisition.mjs';
import {loadCatalog,baseOf} from '../experiments/craft-lab/v2/catalog.mjs';
import {chromatic,colourWeights,nonWhiteChance} from '../experiments/craft-lab/v2/sockets.mjs';

const now=Date.parse('2026-12-09T12:00:00Z'),fresh='2026-12-08T12:00:00Z';
const UNIT={"Jeweller's Orb":0.1,'Orb of Fusing':0.2,'Chromatic Orb':0.1,"Armourer's Scrap":0.2,"Blacksmith's Whetstone":0.1};
const prices=(unit=UNIT)=>({now,key:'fixture',quote:c=>Number.isFinite(unit[c.name])?{cost_class:'exact',chaos:unit[c.name],date:fresh,source:'fixture'}:{cost_class:'unknown'},
 base:()=>({base_price_chaos:3,date:fresh,source:'fixture BaseType',warnings:[]})});

test('socket text, link domination and geometric uses',()=>{
 assert.deepEqual(parseSockets('R-G B').layout,[2,1]);assert.equal(parseSockets('R-G B').count,3);
 assert.equal(parseSockets('R-X'),null);
 assert.equal(dominates([6],[6]),true);assert.equal(dominates([4,1,1],[3,1]),true);assert.equal(dominates([6],[3,3]),false,'one full link merges two groups');
 assert.equal(dominates([3,3],[3,3]),true);assert.equal(dominates([1,1,1],[1,1,1]),true);
 const g=geometricUses(0.5);assert.deepEqual([g.p10,g.p50,g.p90,g.mean],[1,1,4,2]);
 assert.equal(geometricUses(0),null);assert.equal(geometricUses(0.5,0.95).p90,0,'already right in >=90% of cases');
});

test('exact colour probability matches the craft-lab chromatic draw',()=>{
 const cat=loadCatalog(),b=baseOf(cat,'Hubris Circlet'),item={base_id:b.id,item_level:84,quality:20,implicits:[],sockets:{colours:['W','W','W'],links:[2,1]}};
 const groups=parseSockets('G-B B').groups,p=nonWhiteChance(item),w=colourWeights(cat,item),P=colourSuccess(groups,p,w);
 let seed=7,hit=0;const N=40000,rng={int:n=>{seed=(Math.imul(seed,1103515245)+12345)>>>0;return Math.floor(seed/4294967296*n);}};
 for(let i=0;i<N;i++){const it={...item,sockets:{colours:['W','W','W'],links:[2,1]}};chromatic(cat,it,rng,()=>true,false);const c=it.sockets.colours;
  const g1=[c[0],c[1]];if(g1.includes('G')&&g1.includes('B')&&c[2]==='B')hit++;}
 assert.ok(Math.abs(hit/N-P)<4*Math.sqrt(P*(1-P)/N)+1e-4,`MC ${hit/N} vs exact ${P}`);
 assert.equal(colourSuccess(parseSockets('W-W').groups,p,w),1,'white target sockets need nothing');
});

test('6L body: count, links, colours and quality priced from fresh quotes; colours only on the upper side',()=>{
 const r=socketCraftPrice({sockets:'G-B-G-B-B-G',base:'Vaal Regalia',item_level:84,quality:20},{prices:prices()});
 assert.equal(r.status,'estimated');assert.equal(r.complete,true);assert.deepEqual(r.missing,[]);
 const c=Object.fromEntries(r.components.map(x=>[x.component,x]));
 assert.equal(c.count.status,'estimated');assert.ok(c.count.chaos.p90<=350*0.1+1e-9,'never above the bench 6-socket recipe');
 assert.equal(c.links.status,'estimated');assert.ok(c.links.options.some(o=>o.option==='bench:6_links'));assert.ok(c.links.chaos.p90<=1500*0.2+1e-9);
 assert.equal(c.quality.status,'estimated');assert.ok(c.quality.chaos.p10>0);
 assert.equal(c.colours.status,'estimated');assert.ok(c.colours.success_per_chromatic>0&&c.colours.success_per_chromatic<1e-3);
 assert.equal(r.total.low,Math.round((c.count.chaos.p10+c.links.chaos.p10+c.quality.chaos.p10)*100)/100,'colours never in the low bound');
 assert.ok(r.total.high>=r.total.high_without_colours+c.colours.chaos.p90-0.01);
 assert.deepEqual(r.variant_difference,[]);
 const any=socketCraftPrice({sockets:'G-B-G-B-B-G',base:'Vaal Regalia',item_level:84,quality:20},{prices:prices(),colours:'any'});
 assert.equal(any.complete,true);assert.equal(any.total.high,any.total.high_without_colours);assert.equal(any.variant_difference.length,1);
 assert.throws(()=>socketCraftPrice({sockets:'R',base:'Vaal Regalia',item_level:84},{colours:'some'}));
});

test('unknown currency keeps a component unknown (never zero); abyssal and over-class sockets are not estimable',()=>{
 const {"Orb of Fusing":_,...noFusing}=UNIT;
 const r=socketCraftPrice({sockets:'R-R-R-R-R-R',base:'Royal Plate',item_level:86,quality:0},{prices:prices(noFusing)});
 assert.equal(r.complete,false);assert.equal(r.status,'partial');assert.deepEqual(r.missing,['sockets']);
 const links=r.components.find(x=>x.component==='links');assert.equal(links.status,'unknown');assert.equal(links.chaos,null);
 assert.equal(socketCraftPrice({sockets:'R-A',base:'Royal Plate',item_level:86},{prices:prices()}).status,'not_estimable');
 const five=socketCraftPrice({sockets:'R-R-R-R-R',base:'Hubris Circlet',item_level:86},{prices:prices()});
 assert.equal(five.components[0].reason,'more_sockets_than_class_allows');assert.equal(five.complete,false);
 const noPrices=socketCraftPrice({sockets:'R-R',base:'Royal Plate',item_level:86},{prices:null});
 assert.equal(noPrices.complete,false);assert.ok(noPrices.total.low===0&&noPrices.missing.includes('sockets'));
});

test('rare craft price adds the finish and picks the lowest feed base level not below the simulated one',()=>{
 const text=(ilvl,...extra)=>['Rarity: RARE','Test Rare','Hubris Circlet',`Item Level: ${ilvl}`,'Sockets: B-B','Quality: 0','Implicits: 0','+107 to maximum Life','+39% to Fire Resistance',...extra].join('\n');
 const seen=[];
 const p0=prices(),pr={...p0,baseLevels:()=>[82,84,86],base:c=>{seen.push(c.item_level);return p0.base(c);}};
 const episodes=Array.from({length:10},(_,i)=>i%2?{outcome:'success',spent:{'Chaos Orb':2}}:{outcome:'step_limit',spent:{'Chaos Orb':2}});
 const compare=()=>({routes:[{policy:'alch_chaos',status:'estimated',estimate:{episodes:10,simulation:{outcomes:{success:5},episode_spend:episodes},cost:{per_success_with_bench:{'Chaos Orb':4},chaos:{chaos:20,basis:[],dates:[fresh]}}}}],omitted:[]});
 const r=rareCraftPrice(rareAcquisition(text(83),{slot:'Helmet'}),{prices:pr,compare});
 assert.equal(r.status,'estimated');assert.equal(seen.at(-1),84,'83 is not in the feed: next level 84');
 assert.equal(r.base_component.item_level_required,83);assert.match(r.base_component.level_basis,/next_feed_level/);
 assert.equal(r.excluded_operations.length,0,'sockets are priced, not excluded');assert.equal(r.total.complete,true);
 assert.ok(r.total.high>=r.spend_per_success.p90+3+r.finish_component.total.high-0.01);
 assert.equal(r.total.low,Math.round((r.spend_per_success.p10+3+r.finish_component.total.low)*100)/100);
 const at=rareCraftPrice(rareAcquisition(text(84),{slot:'Helmet'}),{prices:pr,compare});assert.equal(at.base_component.level_basis,'feed_line_at_required_level');
 const above=rareCraftPrice(rareAcquisition(text(86),{slot:'Helmet'}),{prices:{...pr,baseLevels:()=>[82,84]},compare});
 assert.equal(above.base_component.reason,'base_item_level_not_in_feed');assert.equal(above.total.complete,false);assert.deepEqual(above.total.lower_bound_only_for,['base']);
 // Without Chromatic quotes the exact colours stay unknown: lower bound only for sockets, never zero.
 const {'Chromatic Orb':_,...noChrom}=UNIT;
 const nc=rareCraftPrice(rareAcquisition(text(84),{slot:'Helmet'}),{prices:{...prices(noChrom),baseLevels:()=>[84]},compare});
 assert.equal(nc.total.complete,false);assert.deepEqual(nc.total.lower_bound_only_for,['sockets']);assert.match(nc.excluded_operations[0].reason,/colours/);
});
