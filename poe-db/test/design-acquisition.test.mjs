import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {rareAcquisition,rareVariants,rareConflictDrops} from '../scripts/design-acquisition.mjs';
import {kitManifest,quoteKit} from '../scripts/price-ledger.mjs';
import {quoteRequests} from '../scripts/price-finalize.mjs';
import {runPob} from '../scripts/pob.mjs';
import {projectRoot} from '../scripts/workspace.mjs';

// Test outputs live in research/lab/tmp-tests and are removed after the file's tests finish.
const tmpDirs=[];const tmpDir=prefix=>{const base=path.join(projectRoot,'research/lab/tmp-tests');fs.mkdirSync(base,{recursive:true});const d=fs.mkdtempSync(path.join(base,prefix));tmpDirs.push(d);return d;};
test.after(()=>{for(const d of tmpDirs)fs.rmSync(d,{recursive:true,force:true});});


const helmet=['Rarity: RARE','Test Rare','Hubris Circlet','Item Level: 84','Quality: 0','Sockets: B-B-B-B','Implicits: 2',
 '{exarch}14% of Physical Damage taken Recouped as Life','{eater}24% increased Attack Damage',
 '+107 to maximum Life','+39% to Fire Resistance','+39% to Cold Resistance','+40 to Intelligence'].join('\n');

test('single explicit affix conflict compares both deletions and retains unknown provenance',()=>{
 const text=['Rarity: RARE','Conflict Test','Profane Wand','Item Level: 84','Sockets: R-B-B','Implicits: 1','14% increased Cast Speed','84% increased Spell Damage','30% increased Lightning Damage','+1 to Level of all Spell Skill Gems'].join('\n');
 const variants=rareConflictDrops({text,slot:'Weapon 1'});
 assert.equal(variants.length,2);
 assert.deepEqual(variants.map(v=>v.removed_lines[0]).sort(),['30% increased Lightning Damage','84% increased Spell Damage']);
 for(const v of variants){assert.notEqual(v.acquisition.structural.status,'fail');assert(v.changes.replace_items[0].text.includes('Sockets: R-B-B'));assert(v.changes.replace_items[0].text.includes('+1 to Level of all Spell Skill Gems'));assert.equal(v.acquisition.acquisition.status,'unknown');}
 assert.deepEqual(rareConflictDrops({text:text.replace('84% increased Spell Damage','{fractured}84% increased Spell Damage'),slot:'Weapon 1'}),[]);
 assert.deepEqual(rareConflictDrops({text:text+'\nunknown modifier text',slot:'Weapon 1'}),[]);
});

test('rare acquisition lists operations and neighbours stay consistent',()=>{
 const a=rareAcquisition(helmet,{slot:'Helmet'});
 assert.equal(a.complete,true,a.reasons.join(','));assert.equal(a.probability,null);assert.equal(a.cost,null);
 assert.deepEqual(a.operations.filter(o=>o.op==='implicit').map(o=>o.source).sort(),['eldritch_eater','eldritch_exarch']);
 assert.equal(a.operations.filter(o=>o.op==='natural_affix').length,4);
 assert.equal(a.craftsim_scenario.target.all.length,4);assert.equal(a.craftsim_scenario.item.base,'Hubris Circlet');
 const {variants,coverage}=rareVariants({text:helmet,slot:'Helmet',limit:6});
 assert(variants.length>=3);assert.equal(coverage.produced,variants.length);
 assert(new Set(variants.map(v=>v.operation.op)).size>=2);
 for(const v of variants){
  const text=v.changes.replace_items[0].text;assert.notEqual(text,helmet);assert(v.acquisition.complete);
  assert(text.includes('Sockets: B-B-B-B')&&text.includes('{exarch}14% of Physical Damage taken Recouped as Life'));
  const n=text.split('\n').length;assert.equal(n,v.operation.op==='drop'?helmet.split('\n').length-1:helmet.split('\n').length);
 }
 // Unknown lines are not repaired or guessed: no variants and an explicit reason.
 const broken=helmet.replace('+40 to Intelligence','+999% increased Nonsense');
 assert.equal(rareAcquisition(broken).complete,false);
 assert.equal(rareVariants({text:broken,slot:'Helmet'}).coverage.skipped,'unmatched_explicit_lines');
 assert.equal(rareAcquisition('Rarity: UNIQUE\nX\nY'),null);
});

test('bench neighbours fill one open affix and two-slot rare packages combine neighbours',async()=>{
 const {rarePackages}=await import('../scripts/design-acquisition.mjs');
 assert(!rareVariants({text:helmet,slot:'Helmet',limit:2}).variants.some(v=>v.operation.op==='bench'));
 const {variants,coverage}=rareVariants({text:helmet,slot:'Helmet',limit:2,bench:3});
 const bench=variants.filter(v=>v.operation.op==='bench');
 assert.equal(bench.length,3);assert.deepEqual(coverage.bench.open,{prefix:2,suffix:0});
 for(const v of bench){
  const text=v.changes.replace_items[0].text,added=text.split('\n').filter(l=>l.startsWith('{crafted}'));
  assert(added.length>=1);assert(text.startsWith(helmet));assert.equal(v.operation.side,'prefix');
  assert(!/^ItemGeneration/.test(v.operation.type));assert(Object.keys(v.operation.recipe.cost).length);
  assert(v.acquisition.complete);assert(v.acquisition.operations.some(o=>o.op==='bench_craft'&&o.mod===v.operation.mod));
 }
 // A crafted mod already present: no second bench neighbour (multimod not modelled).
 const crafted=bench[0].changes.replace_items[0].text;
 assert.equal(rareVariants({text:crafted,slot:'Helmet',limit:1,bench:2}).coverage.bench.skipped,'crafted_mod_present');
 const other=variants.map(v=>({...v,id:v.id.replace('Helmet','Gloves'),resource:'Gloves',changes:{replace_items:[{...v.changes.replace_items[0],slot:'Gloves'}]}}));
 const pk=rarePackages([{slot:'Helmet',variants},{slot:'Gloves',variants:other},{slot:'Ring',variants:[]}],{limit:3});
 assert.equal(pk.length,3);
 for(const p of pk){assert.deepEqual(p.changes.replace_items.map(r=>r.slot),['Helmet','Gloves']);assert.equal(p.operation.parts.length,2);assert(p.acquisition.Helmet&&p.acquisition.Gloves);}
 assert.equal(new Set(pk.map(p=>p.id)).size,3);
 assert.deepEqual(rarePackages([{slot:'Helmet',variants}]),[]);
});

test('PoB-saved rare variant keeps acquisition and stays unpriced without a quote',()=>{
 const base=path.join(projectRoot,'poe-db/fixtures/fireball-control.xml');
 const dir=tmpDir('acq-'),out=path.join(dir,'variant.xml');
 const v=rareVariants({text:helmet,slot:'Helmet',limit:1}).variants[0];
 runPob({input:fs.readFileSync(base),changes:{replace_items:[{slot:'Helmet',text:v.changes.replace_items[0].text}]},scenario:'sustained',saveXml:out});
 const manifest=kitManifest(out),row=manifest.components.find(c=>c.id==='item:Helmet');
 assert(row?.acquisition?.complete,JSON.stringify(row?.acquisition?.reasons));
 const ledger=quoteKit(manifest,{schema:'poe-local-prices/1',league:'L',platform:'pc',quotes:[]},{league:'L',platform:'pc',budgetChaos:1000});
 assert.notEqual(ledger.status,'within_budget');
 const req=quoteRequests([{index:1,ledger}]).requests.find(r=>r.id==='item:Helmet');
 assert.equal(req.variant,row.variant);assert(req.acquisition.operations.length);
});

test('price-aware allocation rotates categories and skips tried moves',async()=>{
 const {allocateMoves,pricePressure}=await import('../scripts/design-local-search.mjs');
 const pool=[{id:'d',kind:'downgrade'},{id:'s',kind:'simplification'},{id:'r1',kind:'rare',operation:{op:'drop'}},{id:'r2',kind:'rare',operation:{op:'raise'}},{id:'u',kind:'item'},{id:'t',kind:'tree'}];
 assert.equal(pricePressure({status:'over_budget'}),'reduce');assert.equal(pricePressure({status:'unconfirmed'}),'explore');
 assert.deepEqual(allocateMoves(pool,{pressure:'reduce',cursor:0,limit:1}).moves.map(m=>m.id),['d']);
 assert.deepEqual(allocateMoves(pool,{pressure:'reduce',cursor:1,limit:1}).moves.map(m=>m.id),['r1']);
 assert.deepEqual(allocateMoves(pool,{pressure:'improve',cursor:0,limit:1}).moves.map(m=>m.id),['r2']);
 assert.deepEqual(allocateMoves(pool,{pressure:'reduce',cursor:0,limit:1,tried:new Set(['d'])}).moves.map(m=>m.id),['r1']);
 assert.deepEqual(allocateMoves(pool,{pressure:'improve',limit:4}).moves.map(m=>m.id),['r2','u','t','r1']);
});

test('quote requests get cached opt-in craft estimates that never price the item',async()=>{
 const {estimatedQuoteRequests}=await import('../scripts/price-finalize.mjs');
 const acq=rareAcquisition(helmet,{slot:'Helmet'}),doc={schema:'poe-quote-requests/1',requests:[{id:'item:Helmet',variant:'a'.repeat(64),kind:'item',acquisition:acq,candidates:[0]},{id:'gem:1:1',variant:'b'.repeat(64),kind:'gem',acquisition:null,candidates:[0]}]};
 assert.equal(estimatedQuoteRequests(doc,undefined),doc);
 const t0=Date.now(),a=estimatedQuoteRequests(doc,{episodes:5,max_steps:10}),first=Date.now()-t0;
 const est=a.requests[0].craft_estimate;assert(['estimated','unknown'].includes(est.cost?.class??est.status));assert.equal(a.requests[1].craft_estimate,undefined);
 assert(!JSON.stringify(est).includes('"exact"')||JSON.stringify(est.never??[]).includes('exact'));
 const t1=Date.now(),b=estimatedQuoteRequests(doc,{episodes:5,max_steps:10});assert.deepEqual(b.requests[0].craft_estimate,est);assert(Date.now()-t1<=first+5);
});

// S1 F9: a line without {crafted} matched to a bench-only (Einhar) mod is not a natural prefix -> unknown, not fail;
// a wand whose four lines can only be prefixes stays an honest structural failure.
test('unmarked bench mod makes structure unknown; four real prefixes still fail',()=>{
 const helm=['Rarity: RARE','Demon Star','Praetor Crown','Item Level: 84','Quality: 20','Sockets: B-B-B-B','Implicits: 0',
  '+15 to Strength','+109 to Armour','+20 to maximum Mana','+47% to Fire Resistance','+62 to maximum Energy Shield','{crafted}74% increased Armour and Energy Shield'].join('\n');
 const h=rareAcquisition(helm,{slot:'Helmet'});
 assert.equal(h.structural.status,'unknown',h.structural.reasons.join(','));
 assert.ok(h.reasons.includes('natural_line_matched_bench_mod:EinharMasterFlatArmour2_'));
 assert.ok(h.operations.some(o=>o.op==='unmarked_bench_mod'&&o.mod==='EinharMasterFlatArmour2_'));
 assert.ok(!h.operations.some(o=>o.op==='natural_affix'&&o.mod==='EinharMasterFlatArmour2_'));
 const wand=['Rarity: RARE','Brood Charm','Convening Wand','Item Level: 85','Quality: 0','Sockets: B-G-B','Implicits: 1','Minions deal 24% increased Damage',
  'Adds 7 to 13 Physical Damage','26% increased Lightning Damage','+94 to maximum Mana','+1 to Level of all Minion Skill Gems','Minions have 18% increased Attack and Cast Speed'].join('\n');
 const w=rareAcquisition(wand,{slot:'Weapon 1'});
 assert.equal(w.structural.status,'fail');assert.deepEqual(w.structural.failures,['too_many_prefixes']);
});

test('a missing Item Level line is not a structural unknown when every explicit modifier drops by item level 86',()=>{
 const text='Rarity: RARE\nX\nAmethyst Ring\nImplicits: 1\n{range:0.5}+(17-23)% to Chaos Resistance\n+40 to maximum Life\n+30% to Fire Resistance';
 const a=rareAcquisition(text,{slot:'Ring 1'});
 assert(!a.reasons.includes('item_level_unknown'),JSON.stringify(a.reasons));
 assert.match(a.operations[0].item_level_basis,/item_level_min to 86/);
});

test('implicit affix capacity applied by appraisal: too many affixes is structural, no capacity unknown',{skip:!fs.existsSync(path.join(projectRoot,'poe-db/cache/knowledge/mods.json'))},()=>{
 const simplex=(...lines)=>['Rarity: RARE','S','Simplex Amulet','Item Level: 84','Implicits: 4','-2 Prefix Modifiers allowed','-1 Suffix Modifier allowed','Implicit Modifiers Cannot Be Changed','100% increased Explicit Modifier magnitudes',...lines].join('\n');
 const one=rareAcquisition(simplex('+110 to Dexterity','+180 to maximum Life'),{slot:'Amulet'});
 assert.ok(!one.reasons.includes('modified_affix_capacity_unverified'));assert.notEqual(one.structural.status,'fail');
 const two=rareAcquisition(simplex('+110 to Dexterity','+180 to maximum Life','+80 to maximum Mana'),{slot:'Amulet'});
 assert.equal(two.structural.status,'fail');assert.ok(two.structural.failures.includes('too_many_prefixes'));
});
