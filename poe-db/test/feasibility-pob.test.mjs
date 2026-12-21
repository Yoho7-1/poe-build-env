import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {dbRoot,projectRoot} from '../scripts/workspace.mjs';
import {runPob} from '../scripts/pob.mjs';
import {readBuild} from '../scripts/analysis-candidates.mjs';
import {physicalSocketCheck} from '../scripts/physical-sockets.mjs';
import {kitManifest} from '../scripts/price-ledger.mjs';
import {finalizeKits} from '../scripts/price-finalize.mjs';
import {generateLocalPackages} from '../scripts/design-generate.mjs';
import {createJob,runJob} from '../scripts/design-jobs.mjs';
import {normaliseChanges} from '../scripts/design-search.mjs';
import {loadGems} from '../scripts/design-generate.mjs';

test('pinned engine roll changes bind identity; real physical links are checked independently',{skip:process.platform!=='win32',timeout:60000},()=>{
 const root=path.join(projectRoot,'research/lab/tmp-tests');fs.mkdirSync(root,{recursive:true});
 const dir=fs.mkdtempSync(path.join(root,'feasibility-pob-'));
 try{
  const xml=fs.readFileSync(path.join(dbRoot,'fixtures/fireball-life-control.xml'),'utf8').replace('+100 to maximum Life','+(50-150) to maximum Life');
  const low=xml.replace('<ModRange id="1" range="0.5"/>','<ModRange id="1" range="0"/>'),high=xml.replace('<ModRange id="1" range="0.5"/>','<ModRange id="1" range="1"/>');
  const a=runPob({input:low,scenario:'sustained'}),b=runPob({input:high,scenario:'sustained'});
  assert(b.output.Life>a.output.Life);
  assert.notEqual(readBuild(null,low).item_identities.get('1').variant,readBuild(null,high).item_identities.get('1').variant);
  assert.equal(a.unparsed_item_modifiers?.length??0,0);assert.equal(b.unparsed_item_modifiers?.length??0,0);
  assert(a.calculation_contract_sha256&&b.applied_supports);
  const broken=readBuild(null,xml.replace('Sockets: B-B-B-B-B-B','Sockets: B B B B B B'));
  broken.groups[0].slot='Body Armour';broken.groups[0].gems.push({name:'Enlighten',skill_id:'SupportEnlighten',gem_id:'Metadata/Items/Gems/SupportGemEnlighten',level:3,quality:0,enabled:true});
  // Unlinked sockets on a modifiable item: relinking is possible, its cost unmodelled -> unknown, never pass.
  assert.deepEqual(physicalSocketCheck(broken).issues.map(i=>i.status+':'+i.code),['unknown:socket_relink_required']);
  broken.slots.set('Body Armour',broken.slots.get('Body Armour')+String.fromCharCode(10)+'Corrupted');
  assert.equal(physicalSocketCheck(broken).status,'fail');
  fs.writeFileSync(path.join(dir,'diagnostics.json'),JSON.stringify({warnings:[a.engine_warnings,b.engine_warnings],applied_supports:b.applied_supports,config:b.config}));
 }finally{if(path.dirname(dir)!==path.resolve(root))throw Error('Invalid fixture directory');fs.rmSync(dir,{recursive:true,force:true});}
});

test('complete SYNTHETIC evidence passes direct/local/job delivery; market conflicts fail before calculations',{skip:process.platform!=='win32',timeout:60000},()=>{
 const root=path.join(projectRoot,'research/lab/tmp-tests');fs.mkdirSync(root,{recursive:true});
 const dir=fs.mkdtempSync(path.join(root,'feasibility-delivery-'));
 try{
  const xml=fs.readFileSync(path.join(dbRoot,'fixtures/fireball-life-control.xml'),'utf8')
   .replace('Quality: 0','Quality: 0\nItem Level: 84')
   .replace('<Skill enabled=','<Skill slot="Body Armour" enabled=')
   .replace(/(<Gem\b[^>]*\blevel=")20"/,(_,prefix)=>prefix+'1"');
  const file=path.join(dir,'base.xml');fs.writeFileSync(file,xml);
  const manifest=kitManifest(file);assert.equal(manifest.feasibility.status,'pass',JSON.stringify(manifest.feasibility));
  const treeOnly=normaliseChanges(file,{tree:{}},loadGems(),{preservePhysicalSockets:true});
  assert.equal(treeOnly.replace_items?.length??0,0,'monetary search preserves unused physical sockets');
  const unlinked=xml.replace('Sockets: B-B-B-B-B-B','Sockets: B B B B B B').replace('</Skill>','<Gem nameSpec="Enlighten" skillId="SupportEnlighten" gemId="Metadata/Items/Gems/SupportGemEnlighten" level="3" quality="0" enabled="true"/></Skill>');
  const brokenFile=path.join(dir,'unlinked.xml');fs.writeFileSync(brokenFile,unlinked);
  assert.throws(()=>normaliseChanges(brokenFile,{tree:{}},loadGems(),{preservePhysicalSockets:true}),/cannot establish physical sockets/);
  const date=new Date().toISOString(),market={league:'SYNTHETIC',platform:'pc'};
  const prices={schema:'poe-local-prices/2',...market,quotes:manifest.components.map(c=>({id:c.id,variant:c.variant,identity_schema:c.identity_schema,quantity:c.quantity,includes:c.includes,source:'SYNTHETIC fixture',date,cost_class:'exact',currency:'chaos',low:1,high:1,
   price_evidence:{scope:'delivered_variant',variant:c.variant,quantity:c.quantity,includes:c.includes,...market,currency:'chaos',low:1,high:1,source:'SYNTHETIC delivered fixture',date},availability:{status:'confirmed',variant:c.variant,quantity:c.quantity,...market,source:'SYNTHETIC fixture',date}}))};
  const request={schema:'poe-design-request/1',classes:[],themes:[],avoid_themes:[],level:90,map_tier:1,platform:'pc',league:'SYNTHETIC',budget:{amount:100,currency:'chaos'},local_base_xml:file,local_prices:prices,local_plans:{schema:'poe-local-plans/1',base_sha256:manifest.xml_sha256,plans:[]}};
  const direct=finalizeKits({xml:file,quotes:prices,request,out:path.join(dir,'direct')});
  assert.equal(direct.selected,0,JSON.stringify(direct.alternatives.map(r=>({failures:r.failures,checks:r.failed_checks,unknown:r.unknown_checks,ledger:r.ledger.status}))));
  assert.equal(direct.certified,true);
  const local=generateLocalPackages({request,localPrices:prices,out:path.join(dir,'local'),budgetCalcs:4});
  assert.equal(local.selected,'local-0');assert.equal(local.certified,true);
  const job=createJob(request,{root:dir,budgetCalcs:4});
  const done=runJob(job.id,{root:dir,execute:(stage,j,out)=>stage==='candidates'?{}:generateLocalPackages({request:j.request,localPrices:j.request.local_prices,out,budgetCalcs:4})});
  assert.equal(done.status,'done');
  const saved=JSON.parse(fs.readFileSync(path.join(dir,'research/lab/jobs',job.id,'generate.json')));assert.equal(saved.certified,true);
  const wrong={...request,platform:'console'};
  assert.throws(()=>finalizeKits({xml:file,quotes:prices,request:wrong,out:path.join(dir,'wrong-direct')}),/Conflicting market/);
  assert.throws(()=>generateLocalPackages({request:wrong,localPrices:prices,out:path.join(dir,'wrong-local'),budgetCalcs:4}),/Conflicting market/);
  assert.throws(()=>createJob(wrong,{root:dir}),/Conflicting market/);
  const partial=generateLocalPackages({request,localPrices:prices,out:path.join(dir,'partial'),budgetCalcs:1});
  assert.equal(partial.status,'partial');assert.equal(partial.certified,false);assert.equal(partial.selected,null);assert.notEqual(partial.packages.certified,true);
 }finally{if(path.dirname(dir)!==path.resolve(root))throw Error('Invalid fixture directory');fs.rmSync(dir,{recursive:true,force:true});}
});

test('audit #3: a gem without colour data still counts its socket (colour does not restrict gems)',()=>{
 const gems=new Map([...loadGems()].map(([k,g])=>[k,{...g,colour:null}]));
 const root=path.join(projectRoot,'research/lab/tmp-tests');fs.mkdirSync(root,{recursive:true});const dir=fs.mkdtempSync(path.join(root,'colourless-'));
 try{
  const file=path.join(dir,'b.xml');fs.writeFileSync(file,fs.readFileSync(path.join(dbRoot,'fixtures/fireball-life-control.xml'),'utf8').replace('<Skill enabled=','<Skill slot="Body Armour" enabled='));
  assert.ok(normaliseChanges(file,{tree:{}},gems));
  assert.throws(()=>normaliseChanges(file,{tree:{}},new Map()),/unknown gem/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
