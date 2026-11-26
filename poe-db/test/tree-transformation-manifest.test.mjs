import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {kitManifest,quoteKit} from '../scripts/price-ledger.mjs';
import {readBuild} from '../scripts/analysis-candidates.mjs';
test('active transformations require exact application purchases; dormant overrides are omitted',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'transformation-'));
 try{
  const xml=fs.readFileSync(new URL('../fixtures/fireball-control.xml',import.meta.url),'utf8');
  const file=path.join(dir,'fixture.xml');
  const node=[...readBuild(null,xml).allocated][0];
  fs.writeFileSync(file,xml.replace('<Overrides/>',`<Overrides><Override nodeId="${node}" dn="Synthetic Tattoo"/><Override nodeId="999999999" dn="Dormant"/></Overrides>`));
  const m=kitManifest(file),rows=m.components.filter(c=>c.kind==='tree_transformation');
  assert.equal(rows.length,1);assert.equal(rows[0].quantity,1);assert.deepEqual(rows[0].includes,['application']);
  assert.equal(rows[0].acquisition.status,'unknown');assert.ok(m.omitted.some(o=>o.reason==='unallocated_tree_override'));
  const q=quoteKit(m,{schema:'poe-local-prices/2',league:'Test',platform:'pc',quotes:[]},{league:'Test',platform:'pc',budgetChaos:10});
  assert.equal(q.status,'unconfirmed');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
