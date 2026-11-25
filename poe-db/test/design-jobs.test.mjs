import {spawnSync} from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createJob,runJob,readJob,operationLock} from '../scripts/design-jobs.mjs';
const request={schema:'poe-design-request/1',classes:[],level:92,map_tier:16};
test('durable stage resume preserves completed candidate work and result',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'poe-job-'));
 try{
  const job=createJob(request,{root});let calls=[];
  assert.throws(()=>runJob(job.id,{root,execute:stage=>{calls.push(stage);if(stage==='generate')throw Error('interrupted');return {saved:true};}}),/interrupted/);
  assert.equal(readJob(job.id,root).stages.candidates.status,'done');
  assert.throws(()=>runJob(job.id,{root,execute:()=>assert.fail()}),/retry/);
  const file=path.join(root,'research/lab/jobs',job.id,'job.json');const state=readJob(job.id,root);state.status='ready';fs.writeFileSync(file,JSON.stringify(state));
  const done=runJob(job.id,{root,execute:stage=>{calls.push(stage);return {verified:true};}});
  assert.deepEqual(calls,['candidates','generate','generate']);assert.equal(done.status,'done');
  runJob(job.id,{root,execute:()=>assert.fail('completed result repeated')});
  assert.equal(done.request.preferences,null);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('operation lock excludes another CLI or UI owner and releases on failure',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'poe-lock-'));
 try{const release=operationLock(root);assert.throws(()=>operationLock(root),/locked/);operationLock(root,release.token)();
 const child=token=>spawnSync(process.execPath,['--input-type=module','-e',"import {operationLock} from "+JSON.stringify(new URL('../scripts/operation-lock.mjs',import.meta.url).href)+";operationLock(process.argv[1],process.argv[2])();",root,token],{encoding:'utf8'});
 assert.equal(child(release.token).status,0);assert.notEqual(child('unrelated-owner').status,0);assert.throws(()=>operationLock(root,'invalid-token'),/locked/);release();const next=operationLock(root);assert.notEqual(next.token,release.token);assert.throws(()=>operationLock(root,release.token),/locked/);next();}
 finally{fs.rmSync(root,{recursive:true,force:true});}
});
