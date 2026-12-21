import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {runPob} from '../scripts/pob.mjs';
import {projectRoot} from '../scripts/workspace.mjs';
test('worker separates inactive unparsed variants while retaining selected unknown modifiers',()=>{
 const input=fs.readFileSync(path.join(projectRoot,'poe-db/fixtures/fireball-control.xml'));
 const text=['Rarity: UNIQUE','Diagnostic Test','Onyx Amulet','Variant: A','Variant: B','Selected Variant: 1','Implicits: 0','{variant:1}7% increased Nonsense','{variant:2}9% increased OtherNonsense'].join('\n');
 const run=runPob({input,scenario:'sustained',changes:{replace_items:[{slot:'Amulet',text}]},full:true,noCache:true});
 assert(!run.error);
 const active=(run.unparsed_item_modifiers??[]).filter(x=>x.slot==='Amulet').map(x=>x.line);
 const inactive=(run.inactive_unparsed_item_modifiers??[]).filter(x=>x.slot==='Amulet').map(x=>x.line);
 assert.deepEqual(active,['7% increased Nonsense']);
 assert.deepEqual(inactive,['9% increased OtherNonsense']);
});
