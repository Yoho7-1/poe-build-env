import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {searchBuilds} from '../ui/search.mjs';
test('search filters hosts, tracks duplicates and quality failures and stops at the genuine new-build target',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'poe-search-'));const loaded=[];
 try{
 const result=await searchBuilds({root,target:1,delayMs:0,update:()=>{},stopped:()=>false,discover:async({out})=>{
  fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'index.json'),JSON.stringify({cards:[{title:'Test',pob:['https://poe.ninja/poe1/pob/no','https://pobb.in/duplicate','https://pobb.in/fail','https://pobb.in/new','https://pobb.in/unneeded']}]}));return {pages:1,feeds:[]};
 },load:async url=>{loaded.push(url);if(url.endsWith('/duplicate'))return {duplicate:true};if(url.endsWith('/fail'))throw Error('held-out');return {};}});
 assert.equal(result.added,1);assert.equal(result.duplicates,1);assert.equal(result.excluded,1);assert.equal(loaded.length,3);assert.ok(!loaded.some(u=>u.includes('poe.ninja')));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
