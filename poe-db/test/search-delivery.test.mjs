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
import {searchBuild,normaliseChanges} from '../scripts/design-search.mjs';
import {loadGems} from '../scripts/design-generate.mjs';

test('automatic search preserves delivered sockets, resource and price gates with verified XML',{skip:process.platform!=='win32',timeout:60000},()=>{
 const root=path.join(projectRoot,'research/lab/tmp-tests');fs.mkdirSync(root,{recursive:true});const dir=fs.mkdtempSync(path.join(root,'search-delivery-'));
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
delete request.local_plans;
 const result=generateLocalPackages({request,localPrices:prices,out:path.join(dir,'search'),budgetCalcs:24});
 assert.equal(result.status,'done',result.reason);assert.equal(result.certified,true);assert.ok(result.selected);assert.ok(result.calculations.used<=24);
 const coverage=JSON.parse(fs.readFileSync(path.join(dir,'search/automatic-search.json')));assert.ok(coverage.considered.length);assert.ok(coverage.budget_plan.states>1);
 const row=result.packages.alternatives.find(r=>'local-'+r.index===result.selected);const selected=readBuild(path.resolve(projectRoot,row.xml));assert.equal(physicalSocketCheck(selected).status,'pass');
 assert.equal(row.ledger.status,'within_budget');assert.equal(row.export_valid,true);assert.ok(!row.failed_checks.length);assert.ok(row.diagnostics.applied_supports);
 const joint=searchBuild({file,out:path.join(dir,'joint'),gems:loadGems(),cards:[],maxChaos:0,budgetCalcs:8,width:2,rounds:2});assert.ok(joint.budget.used<=8);assert.equal(joint.export_verification.valid,true);assert.equal(joint.result_valid,true);assert.ok(joint.coverage.evaluated>0);
 }finally{if(path.dirname(dir)!==path.resolve(root))throw Error('Invalid fixture directory');fs.rmSync(dir,{recursive:true,force:true});}
});
