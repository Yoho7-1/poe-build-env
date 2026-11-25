import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {once} from 'node:events';
import {createTrainingServer} from '../ui/server.mjs';import {atomicJson} from '../scripts/workspace.mjs';
test('one project has one UI owner and the lease releases on close',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'poe-owner-'));let server=createTrainingServer({root});server.listen(0,'127.0.0.1');await once(server,'listening');
 try{assert.throws(()=>createTrainingServer({root}),/уже запущена/);await new Promise(r=>server.close(r));server=createTrainingServer({root});server.listen(0,'127.0.0.1');await once(server,'listening');}
 finally{if(server.listening)await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});}
});
test('interrupted uploads return to the queue once and corrupt state uses the last valid backup',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'poe-resume-')),dir=path.join(root,'research/lab/ui');
 atomicJson(path.join(dir,'automation.json.bak'),{enabled:false,pending:['queued'],error:null});fs.writeFileSync(path.join(dir,'automation.json'),'{broken');
 atomicJson(path.join(dir,'runs/job/session.json'),{id:'job',status:'running',files:['done','unfinished'],results:[{upload:'done',status:'done'}],events:[]});
 const server=createTrainingServer({root});server.listen(0,'127.0.0.1');await once(server,'listening');
 try{const state=await(await fetch(`http://127.0.0.1:${server.address().port}/api/state`)).json();assert.deepEqual(state.automation.pending,['unfinished','queued']);assert.equal(state.runs[0].status,'interrupted');assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'runs/job/session.json'))).status,'interrupted');}
 finally{await new Promise(r=>server.close(r));fs.rmSync(root,{recursive:true,force:true});}
});
