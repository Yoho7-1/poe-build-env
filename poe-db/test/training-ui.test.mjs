import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createTrainingServer, runCommand, buildLink } from '../ui/server.mjs';
import { deflateSync } from 'node:zlib';
import { trainBatch } from '../ui/training.mjs';
import {ensureBaseline,snapshotModel,learningStatus,evaluationTrigger} from '../scripts/learning.mjs';
import { atomicJson } from '../scripts/workspace.mjs';
import { loadAblationRows, trainTierModel } from '../scripts/corpus-learn.mjs';

const fixture = fileURLToPath(new URL('../fixtures/fireball-control.xml', import.meta.url));
const xml = fs.readFileSync(fixture, 'utf8');
const temporary = () => fs.mkdtempSync(path.join(os.tmpdir(), 'poe-training-ui-'));

test('personal pobb.in build URLs retain their user path and accept a single build only',()=>{
  assert.equal(buildLink('https://pobb.in/u/author%231234/abc-123').raw,'https://pobb.in/u/author%231234/abc-123/raw');
  assert.equal(buildLink('https://pobb.in/u/author/abc-123/raw').name,'pobb.in-abc-123.xml');
  assert.throws(()=>buildLink('https://pobb.in/u/author'));
});

test('older link uploads migrate every tree, retain provenance and deduplicate the original',async()=>{
  const root=temporary(),old=xml.replaceAll('3_30','3_29');let migrations=0;
  const server=createTrainingServer({root,autoDelay:60000,fetchSource:async()=>({bytes:Buffer.from(old)}),runner:async args=>{
    migrations++;assert.deepEqual(args.slice(0,2),['pob','migrate']);
    const original=fs.readFileSync(args[2],'utf8');assert.equal(original,old.trim());
    fs.writeFileSync(args[4],original.replaceAll('3_29','3_30'));
    return {tree_version:'3_30',warnings:[{code:'migration_requires_review'}]};
  }});
  server.listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}`;
  const post=async(route,data)=>{const r=await fetch(base+route,{method:'POST',headers:{Origin:base,'X-Lab-UI':'1','Content-Type':'application/json'},body:JSON.stringify(data)});return {status:r.status,data:await r.json()};};
  try{
    const first=await post('/api/link',{url:'https://pobb.in/test-old'});assert.equal(first.status,200,JSON.stringify(first.data));
    assert.deepEqual(first.data.migration.from,['3_29']);
    assert.equal(fs.readFileSync(path.join(root,first.data.migration.original),'utf8'),old.trim());
    assert.ok(fs.existsSync(path.join(root,first.data.migration.report)));
    const duplicate=await post('/api/upload',{name:'old.xml',xml:old});assert.equal(duplicate.data.id,first.data.id);assert.equal(migrations,1);
    assert.equal((await post('/api/upload',{name:'unsupported.xml',xml:xml.replaceAll('3_30','3_27')})).status,400);
  }finally{await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});}
});

test('pending queue cancellation is persistent, reversible and cannot change the active batch', async () => {
  const root=temporary();let release;
  const gate=new Promise(r=>{release=r;});
  let calls=0;
  let server=createTrainingServer({root,autoDelay:60000,train:async ({files})=>{calls++;await gate;return {status:'done',results:files.map(f=>({upload:f.id,status:'done'})),note:'Done'};}});
  const listen=async()=>{server.listen(0,'127.0.0.1');await once(server,'listening');return `http://127.0.0.1:${server.address().port}`;};
  let base=await listen();
  const post=async(route,data,origin=base)=>{const r=await fetch(base+route,{method:'POST',headers:{Origin:origin,'X-Lab-UI':'1','Content-Type':'application/json'},body:JSON.stringify(data)});return {status:r.status,data:await r.json()};};
  try {
    const a=(await post('/api/upload',{name:'active.xml',xml})).data;
    const b=(await post('/api/upload',{name:'pending.xml',xml:xml.replace('</PathOfBuilding>','<!-- queued -->\n</PathOfBuilding>')})).data;
    await post('/api/train',{files:[a.id]});
    assert.equal((await post('/api/queue',{operation:'cancel',files:[b.id]},'https://untrusted.example')).status,403);
    assert.equal((await post('/api/queue',{operation:'cancel',files:[a.id,b.id]})).status,409);
    assert.equal((await post('/api/queue',{operation:'cancel',files:[a.id]})).status,409);
    assert.equal((await post('/api/queue',{operation:'add',files:[a.id]})).status,409);
    const cancelled=await post('/api/queue',{operation:'cancel',files:[b.id]});
    assert.equal(cancelled.status,200);assert.deepEqual(cancelled.data.pending,[]);
    assert.equal((await post('/api/queue',{operation:'cancel',files:[b.id]})).status,409);
    assert.equal(fs.existsSync(path.join(root,'research/lab/ui/uploads',b.id+'.xml')),true);
    assert.equal((await (await fetch(base+'/api/state')).json()).uploads.length,2);
    assert.deepEqual((await post('/api/queue',{operation:'add',files:[b.id]})).data.pending,[b.id]);
    assert.deepEqual((await post('/api/queue',{operation:'add',files:[b.id]})).data.pending,[b.id]);
    await post('/api/queue',{operation:'cancel',files:[b.id]});
    assert.equal(calls,1);
    release();
    while((await(await fetch(base+'/api/state')).json()).runs.some(j=>j.status==='running'))await new Promise(r=>setTimeout(r,5));
    await new Promise(r=>server.close(r));
    server=createTrainingServer({root,autoDelay:60000});base=await listen();
    const state=await(await fetch(base+'/api/state')).json();
    assert.deepEqual(state.automation.pending,[]);assert.equal(state.uploads.length,2);
  } finally {release();if(server.listening)await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});}
});

test('pending queue validates all ids before cancelling and preserves newer arrivals', async () => {
  const root=temporary(),server=createTrainingServer({root,autoDelay:60000});
  server.listen(0,'127.0.0.1');await once(server,'listening');const base=`http://127.0.0.1:${server.address().port}`;
  const post=async(route,data)=>{const r=await fetch(base+route,{method:'POST',headers:{Origin:base,'X-Lab-UI':'1','Content-Type':'application/json'},body:JSON.stringify(data)});return {status:r.status,data:await r.json()};};
  try {
    const a=(await post('/api/upload',{name:'first.xml',xml})).data;
    const b=(await post('/api/upload',{name:'new-arrival.xml',xml:xml.replace('</PathOfBuilding>','<!-- new -->\n</PathOfBuilding>')})).data;
    for(const data of [{operation:'cancel',files:[]},{operation:'cancel',files:[a.id,a.id]},{operation:'invalid',files:[a.id]},{operation:'add',files:[42]}])assert.equal((await post('/api/queue',data)).status,400);
    assert.equal((await post('/api/queue',{operation:'cancel',files:[a.id,'unknown']})).status,404);
    assert.deepEqual((await(await fetch(base+'/api/state')).json()).automation.pending,[a.id,b.id]);
    assert.deepEqual((await post('/api/queue',{operation:'cancel',files:[a.id]})).data.pending,[b.id]);
  } finally {await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});}
});

test('shutdown waits for a safe boundary, blocks writes and preserves queued work', async () => {
  const root=temporary();let release,stoppedAtBoundary=false;
  const gate=new Promise(r=>{release=r;});
  const server=createTrainingServer({root,autoDelay:60000,train:async ({files,stopped})=>{
    await gate;stoppedAtBoundary=stopped();
    if(stoppedAtBoundary)throw Object.assign(new Error('Safe stop'),{stopped:true});
    return {status:'done',results:files.map(f=>({upload:f.id,status:'done'})),note:'Done'};
  }});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  const post=async(route,data,origin=base)=>{
    const response=await fetch(base+route,{method:'POST',headers:{Origin:origin,'X-Lab-UI':'1','Content-Type':'application/json'},body:JSON.stringify(data)});
    return {status:response.status,data:await response.json()};
  };
  try {
    assert.equal((await post('/api/shutdown',{},'https://untrusted.example')).status,403);
    const a=(await post('/api/upload',{name:'active.xml',xml})).data;
    const b=(await post('/api/upload',{name:'pending.xml',xml:xml.replace('</PathOfBuilding>','<!-- pending -->\n</PathOfBuilding>')})).data;
    const started=(await post('/api/train',{files:[a.id]})).data;
    const closed=once(server,'close');
    const shutdown=await post('/api/shutdown',{});
    assert.deepEqual(shutdown,{status:200,data:{shutdown:true,waiting:true}});
    assert.equal(server.listening,true);
    assert.equal((await post('/api/automation',{enabled:true})).status,503);
    assert.equal((await post('/api/train',{files:[b.id]})).status,503);
    assert.equal((await post('/api/upload',{name:'more.xml',xml})).status,503);
    const state=await (await fetch(base+'/api/state')).json();
    assert.equal(state.shutdown,true);assert.equal(state.runs[0].status,'stopping');
    release();await closed;
    assert.equal(stoppedAtBoundary,true);
    assert.equal(JSON.parse(fs.readFileSync(path.join(root,'research/lab/ui/runs',started.id,'session.json'))).status,'stopped');
    const settings=JSON.parse(fs.readFileSync(path.join(root,'research/lab/ui/automation.json')));
    assert.equal(settings.enabled,false);assert.deepEqual(settings.pending,[b.id]);
  } finally {release();if(server.listening)await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});}
});

test('idle shutdown acknowledges before closing and restores the paused queue on next launch', async () => {
  const root=temporary();let server=createTrainingServer({root,autoDelay:60000});
  const listen=async()=>{server.listen(0,'127.0.0.1');await once(server,'listening');return `http://127.0.0.1:${server.address().port}`;};
  try {
    const base=await listen();
    const post=async(route,data)=>(await fetch(base+route,{method:'POST',headers:{Origin:base,'X-Lab-UI':'1','Content-Type':'application/json'},body:JSON.stringify(data)})).json();
    const upload=await post('/api/upload',{name:'pending.xml',xml});
    const closed=once(server,'close');
    assert.deepEqual(await post('/api/shutdown',{}),{shutdown:true,waiting:false});await closed;
    server=createTrainingServer({root,autoDelay:10});
    const next=await listen();const state=await(await fetch(next+'/api/state')).json();
    assert.equal(state.shutdown,false);assert.equal(state.automation.enabled,false);
    assert.deepEqual(state.automation.pending,[upload.id]);assert.equal(state.runs.length,0);
  } finally {if(server.listening)await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});}
});

test('automatic queue batches uploads, survives a closed client, pauses on stop and ignores duplicates', async () => {
  const root=temporary(), calls=[];
  let release;
  const gate=new Promise(r=>{release=r;});
  const server=createTrainingServer({root,autoDelay:30,train:async ({files,stopped})=>{
    calls.push(files.map(f=>f.id));
    if(calls.length===1)await gate;
    return {status:stopped()?'stopped':'done',results:files.map(f=>({upload:f.id,status:'done'})),note:'Finished'};
  }});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  const post=async (route,data)=>{const response=await fetch(base+route,{method:'POST',headers:{Origin:base,'X-Lab-UI':'1','Content-Type':'application/json'},body:JSON.stringify(data)});assert.equal(response.status,200);return response.json();};
  const waitFor=async predicate=>{const end=Date.now()+2000;while(!predicate()){if(Date.now()>end)throw new Error('Queue did not advance');await new Promise(r=>setTimeout(r,10));}};
  try {
    const a=await post('/api/upload',{name:'a.xml',xml});
    const b=await post('/api/upload',{name:'b.xml',xml:xml.replace('</PathOfBuilding>','<!-- second -->\n</PathOfBuilding>')});
    await waitFor(()=>calls.length===1);
    assert.deepEqual(calls[0],[a.id,b.id]);
    await post('/api/upload',{name:'duplicate.xml',xml});
    const c=await post('/api/upload',{name:'c.xml',xml:xml.replace('</PathOfBuilding>','<!-- third -->\n</PathOfBuilding>')});
    const state=await (await fetch(base+'/api/state')).json();
    assert.deepEqual(state.automation.pending,[c.id]);
    await post('/api/stop',{id:state.runs[0].id});
    release();
    await waitFor(()=>!fs.readFileSync(path.join(root,'research/lab/ui/runs',state.runs[0].id,'session.json'),'utf8').includes('"status": "stopping"'));
    assert.equal(JSON.parse(fs.readFileSync(path.join(root,'research/lab/ui/automation.json'))).enabled,false);
    assert.equal(calls.length,1);
    await post('/api/automation',{enabled:true});
    await waitFor(()=>calls.length===2);
    assert.deepEqual(calls[1],[c.id]);
    await waitFor(()=>JSON.parse(fs.readFileSync(path.join(root,'research/lab/ui/automation.json'))).pending.length===0);
  } finally {release();await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});}
});

test('automatic queue resumes persisted pending uploads after restart and pauses on failure', async () => {
  const root=temporary();let count=0;
  const serve=async train=>{const server=createTrainingServer({root,autoDelay:20,train});server.listen(0,'127.0.0.1');await once(server,'listening');return server;};
  const post=async (server,route,data)=>{const base=`http://127.0.0.1:${server.address().port}`;return (await fetch(base+route,{method:'POST',headers:{Origin:base,'X-Lab-UI':'1','Content-Type':'application/json'},body:JSON.stringify(data)})).json();};
  let server=await serve(async()=>{throw new Error('Unexpected training');});
  try {
    await post(server,'/api/automation',{enabled:false});
    await post(server,'/api/upload',{name:'pending.xml',xml});
    await new Promise(r=>server.close(r));
    const file=path.join(root,'research/lab/ui/automation.json');
    const settings=JSON.parse(fs.readFileSync(file));settings.enabled=true;atomicJson(file,settings);
    server=await serve(async()=>{count++;throw new Error('Synthetic calculation failure');});
    const end=Date.now()+2000;
    while(JSON.parse(fs.readFileSync(file)).enabled){if(Date.now()>end)throw new Error('Queue did not pause');await new Promise(r=>setTimeout(r,10));}
    assert.equal(count,1);
    assert.match(JSON.parse(fs.readFileSync(file)).error,/Synthetic calculation failure/);
  } finally {if(server.listening)await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});}
});

test('automatic training UI: upload deduplication, origin gate, queue, safe stop and durable history', async () => {
  const root = temporary();
  let release;
  const gate = new Promise(r => { release = r; });
  const server = createTrainingServer({ root, train: async ({ stopped, files, update }) => {
    update({ stage: 'validate', text: 'Validation' });
    await gate;
    if (stopped()) throw Object.assign(new Error('stopped'), { stopped: true });
    return { status: 'no_data', results: files.map(f => ({ upload: f.id, status: 'excluded' })), note: 'No suitable data' };
  } });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = async (url, body, origin = base) => {
    const r = await fetch(base + url, { method:'POST', headers:{ 'Content-Type':'application/json','X-Lab-UI':'1',Origin:origin }, body:JSON.stringify(body) });
    return { status:r.status, data:await r.json() };
  };
  try {
    assert.equal((await fetch(base)).status, 200);
    assert.equal((await fetch(base + '/server.mjs')).status, 404);
    assert.equal((await post('/api/upload', { name:'a.xml',xml }, 'https://untrusted.example')).status, 403);
    const uploaded = await post('/api/upload', { name:'A.xml',xml });
    assert.equal(uploaded.status, 200);
    const duplicate = await post('/api/upload', { name:'renamed.xml',xml });
    assert.equal(duplicate.data.id, uploaded.data.id);
    assert.equal(duplicate.data.duplicate, true);
    assert.equal((await post('/api/upload', { name:'unsupported.xml',xml:xml.replaceAll('3_30','3_27') })).status, 400);
    assert.equal((await post('/api/train', { files:['../../arbitrary'] })).status, 400);
    const started = await post('/api/train', { files:[uploaded.data.id] });
    assert.equal(started.status, 200);
    assert.equal((await post('/api/train', { files:[uploaded.data.id] })).status, 409);
    assert.equal((await post('/api/stop', { id:started.data.id })).status, 200);
    release();
    const deadline = Date.now() + 2000;
    let snapshot;
    do { snapshot = await (await fetch(base + '/api/state')).json(); } while(snapshot.runs[0].status === 'stopping' && Date.now() < deadline);
    assert.equal(snapshot.runs[0].status, 'stopped');
    assert.equal(snapshot.uploads.length, 1);
    assert.equal(fs.existsSync(path.join(root,'research/lab/ui/runs',started.data.id,'session.json')), true);
    assert.equal(fs.existsSync(path.join(root,'research/lab/ledger.jsonl')), false);
  } finally { release(); await new Promise(r => server.close(r)); fs.rmSync(root,{recursive:true,force:true}); }
});

function pipelineFixture(root, { errors = false, heldout = false, minNewFamilies = null } = {}) {
  const card = { identity:{ level:95,pob_sha256:'0123456789abcdef0123456789abcdef',file:'0123456789abcdef.xml' }, signature:'test-signature', features:{ ascendancy:'Elementalist',main_skill:'Fireball' }, skills:{ main_selection:{saved_group:1,chosen_group:2} }, quality:{engine_warnings:[],unparsed_item_modifiers:0} };
  if(heldout) atomicJson(path.join(root,'research/lab/corpus/heldout/cards/test.json'),card);
  const calls=[];
  const command=async args=>{
    calls.push(args);
    if(args[0]==='learning'){
      if(args[1]==='baseline')return {id:ensureBaseline(root)};
      if(args[1]==='candidate'){const v=snapshotModel(root);return {id:v.id,builds:v.model.builds,components:v.model.rows,keys:Object.keys(v.model.keys).length};}
      if(args[1]==='trigger')return evaluationTrigger(args[2],{root,minNewFamilies});
      if(args[1]==='evaluate')return {decision:'insufficient_data',reasons:['Test has no held-out set']};
      if(args[1]==='status')return learningStatus(root);
      throw new Error('Unexpected learning operation');
    }
    if(args[0]==='build')return card;
    if(args[0]==='corpus'&&args[1]==='add'){
      const target=path.join(root,'research/lab/corpus/xml',card.identity.file);
      fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,xml);
      atomicJson(path.join(root,'research/lab/cards/test.json'),card);
      return {xml:target};
    }
    if(args[0]==='analyze'){
      if(args.includes('--plan'))return {components:[{}]};
      // Full provenance as required by the package 31 eligibility rules (identity, engine contract, scope, thresholds, baseline values).
      return { analysis:'ablation',game:'poe1',patch:'3.30',scenario:'sustained',thresholds:{core:25,major:10,minor:2},contract:{input_sha256:card.identity.pob_sha256,calculation_contract_sha256:'test-contract',engine_commit:JSON.parse(fs.readFileSync(new URL('../environment.lock.json',import.meta.url))).versions.pob_commit,scenario:'sustained'},truncated:0,baseline:{engine_warnings:[],values:{dps:1}},summary:{core:['Support X'],major:[]},rows:[{kind:'supports',label:'Support X',tier:errors?'error':'core',...(errors?{error:'engine failure'}:{}),offense_loss_pct:33,defense_loss_pct:0}] };
    }
    if(args[0]==='corpus'&&args[1]==='learn'){
      const m=trainTierModel(loadAblationRows({directory:path.join(root,'research/lab/corpus/ablation')}));
      atomicJson(path.join(root,'research/lab/corpus/tier-model.json'),m);
      return {builds:m.builds,components:m.rows,keys:Object.keys(m.keys).length};
    }
    throw new Error(`Unexpected command ${args}`);
  };
  return {calls,command};
}

test('automatic pipeline: full ablation becomes real training rows, selected main group is preserved', async()=>{
  const root=temporary();
  try{
    const {command,calls}=pipelineFixture(root,{minNewFamilies:1});
    const events=[];
    const result=await trainBatch({root,files:[{id:'sample',name:'sample.xml',path:fixture}],id:'test-run',command,update:e=>events.push(e),budget:{hosts:8,concurrency:4,builds:2}});
    assert.equal(result.evaluation.trigger.new_families,1);
    assert.equal(calls.find(c=>c[0]==='analyze'&&!c.includes('--plan'))[calls.find(c=>c[0]==='analyze'&&!c.includes('--plan')).indexOf('--concurrency')+1],'4');
    assert.equal(result.status,'done');assert.equal(result.candidate_model.builds,1);assert.equal(result.candidate_model.components,1);assert.equal(result.model.builds,0);assert.equal(result.evaluation.decision,'insufficient_data');
    assert.deepEqual([...new Set(events.map(e=>e.stage))],['snapshot','validate','import','analyze','learn','validate_model','decision','summary']);
    const analyze=calls.find(c=>c[0]==='analyze'&&!c.includes('--plan'));
    assert.equal(analyze.includes('--limit'),false);
    const changes=JSON.parse(fs.readFileSync(analyze[analyze.indexOf('--changes')+1],'utf8'));
    assert.equal(changes.selection.main_socket_group,2);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('automatic pipeline: a candidate with too few new families is not evaluated; the reason is kept',async()=>{
  const root=temporary();
  try{
    const {command,calls}=pipelineFixture(root);
    const result=await trainBatch({root,files:[{id:'sample',name:'sample.xml',path:fixture}],id:'test-run',command,update:()=>{}});
    assert.equal(result.evaluation.decision,'deferred');
    assert.equal(calls.some(c=>c[0]==='learning'&&c[1]==='evaluate'),false);
    assert.match(result.evaluation.reasons[0],/1 из 5/);
    assert.equal(result.activation,null);assert.equal(learningStatus(root).active.id,result.evaluation.baseline);
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('automatic pipeline: held-out leakage and incomplete ablations never train',async()=>{
  for(const settings of [{heldout:true},{errors:true}]){
    const root=temporary();
    try{
      const {command,calls}=pipelineFixture(root,settings);
      const r=await trainBatch({root,files:[{id:'sample',name:'sample.xml',path:fixture}],id:'test-run',command,update:()=>{}});
      assert.equal(r.status,'no_data');
      assert.equal(calls.some(c=>c[0]==='corpus'&&c[1]==='learn'),false);
      assert.equal(fs.existsSync(path.join(root,'research/lab/corpus/ablation/0123456789abcdef.json')),false);
    }finally{fs.rmSync(root,{recursive:true,force:true});}
  }
});

test('UI command bridge invokes the real offline CLI',async()=>{
  const result=await runCommand(['pob','inspect',fixture]);
  assert.equal(result.tree_version,'3_30');
});

test('build links: supported share hosts only, strict path, no credentials or custom ports',()=>{
  assert.equal(buildLink('https://pobb.in/abc-123?x=1').raw,'https://pobb.in/abc-123/raw');
  assert.equal(buildLink('pob.codes/b/abc_123').raw,'https://api.pob.codes/abc_123/raw');
  assert.equal(buildLink('https://pastebin.com/raw/AbC123').raw,'https://pastebin.com/raw/AbC123');
  for(const link of ['http://pobb.in/a','https://evil.example/a','https://pobb.in.evil.example/a','https://user:password@pobb.in/a','https://pobb.in:1234/a','https://pobb.in/a/b','https://127.0.0.1/a','https://youtube.com/a','https://poe.ninja/builds/a']) assert.throws(()=>buildLink(link));
});

test('link import: cached-source contract, compressed PoB decoding, provenance and file deduplication',async()=>{
  const root=temporary(),calls=[];
  const code=deflateSync(Buffer.from(xml)).toString('base64').replaceAll('+','-').replaceAll('/','_');
  const server=createTrainingServer({root,fetchSource:async(url,opts)=>{calls.push({url,opts});return {bytes:Buffer.from(code),metadata:{obtained_at:'2026-11-24T12:00:00Z'},cache_hit:true};}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const base=`http://127.0.0.1:${server.address().port}`;
  const post=async(url,b)=>{const r=await fetch(base+url,{method:'POST',headers:{Origin:base,'Content-Type':'application/json','X-Lab-UI':'1'},body:JSON.stringify(b)});return {status:r.status,data:await r.json()};};
  try{
    assert.equal((await post('/api/link',{url:'https://poe.ninja/builds/a'})).status,400);
    assert.equal(calls.length,0);
    const got=await post('/api/link',{url:'https://pobb.in/TestBuild'});
    assert.equal(got.status,200);assert.equal(got.data.source,'https://pobb.in/TestBuild');
    assert.equal(got.data.cache_hit,true);
    assert.equal(calls[0].url,'https://pobb.in/TestBuild/raw');
    assert.equal(calls[0].opts.maxBytes,8000000);
    const duplicate=await post('/api/upload',{name:'same.xml',xml});
    assert.equal(duplicate.data.id,got.data.id);
    assert.equal(duplicate.data.duplicate,true);
    const s=await(await fetch(base+'/api/state')).json();assert.equal(s.uploads.length,1);
    const saved=fs.readFileSync(path.join(root,'research/lab/ui/uploads',got.data.id+'.xml'),'utf8');
    assert.equal(saved.trim(),xml.trim());
  }finally{await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});}
});

test('UI decision dictionaries label a deferred evaluation', () => {
  const app = fs.readFileSync(fileURLToPath(new URL('../ui/app.js', import.meta.url)), 'utf8');
  for (const fn of ['function evaluationPanel', 'function evaluationsList']) {
    const body = app.slice(app.indexOf(fn), app.indexOf('\nfunction ', app.indexOf(fn) + 1));
    assert.match(body, /deferred:'Отложено до новых данных'/, fn);
  }
});
