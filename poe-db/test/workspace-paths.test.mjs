import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { projectRoot, resolveBaseXml } from '../scripts/workspace.mjs';

test('stage handoff XML paths resolve from the project root when the CLI runs elsewhere',()=>{
 const prev=process.cwd();process.chdir(path.join(projectRoot,'poe-db'));
 try{
  assert.equal(resolveBaseXml('poe-db/fixtures/fireball-control.xml'),path.resolve(projectRoot,'poe-db/fixtures/fireball-control.xml'));
  assert.equal(resolveBaseXml('fixtures/fireball-control.xml'),'fixtures/fireball-control.xml'); // exists from cwd: unchanged
  assert.equal(resolveBaseXml('missing/nowhere.xml'),'missing/nowhere.xml');
  assert.deepEqual(resolveBaseXml(['fixtures/fireball-control.xml']),['fixtures/fireball-control.xml']);
  assert.equal(resolveBaseXml(undefined),undefined);
 }finally{process.chdir(prev);}
});
