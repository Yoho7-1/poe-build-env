import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {dbRoot} from '../scripts/workspace.mjs';
import {runPob} from '../scripts/pob.mjs';
import {pobUniques,uniqueItemText,readBuild} from '../scripts/analysis-candidates.mjs';
import {modelledItemAlternative,architectureRepairPlans} from '../scripts/design-architecture-repair.mjs';
import {loadGems} from '../scripts/design-generate.mjs';
import {evidenceChecks} from '../scripts/design-state.mjs';

test('unmodelled unique drawback is replaced by a legal whole item; the main link stays intact',()=>{
 const xml=fs.readFileSync(path.join(dbRoot,'fixtures/fireball-control.xml'),'utf8');
 const raw=pobUniques().get('Dawnbreaker')[0];
 const run=runPob({input:xml,scenario:'sustained',changes:{replace_items:[{slot:'Weapon 2',text:uniqueItemText(raw.raw,raw.current?.[0]?.index??null)}]},full:true});
 // The planner reads exact XML, so use the engine's exported artifact.
 // The ordinary runner exposes export via saveXml; keeping this input construction explicit also tests the CLI contract.
 const file=path.join(dbRoot,'cache','architecture-repair-control.xml');if(fs.existsSync(file))fs.rmSync(file);
 runPob({input:xml,scenario:'sustained',changes:{replace_items:[{slot:'Weapon 2',text:uniqueItemText(raw.raw,raw.current?.[0]?.index??null)}]},saveXml:file});
 const exact=fs.readFileSync(file,'utf8'),gem=[...loadGems().values()].find(g=>g.name==='Fireball'&&!g.is_support);
 const changes=modelledItemAlternative({xml:exact,run,gem});
 assert.ok(readBuild(null,exact).slots.get('Weapon 2').includes('-1% Chance to Block Attack Damage'));
 assert.ok(changes.replace_items.some(i=>i.slot==='Weapon 2'&&i.text.includes('Item Builder Rare')));
 assert.ok(changes.replace_items.every(i=>!i.text.includes('Dawnbreaker')));
 assert.equal(modelledItemAlternative({xml:exact,run:{...run,unparsed_item_modifiers:[{slot:'unresolved_source',line:'unknown effect'}]},gem}),null);
 const plans=architectureRepairPlans({xml:exact,run,gem,gems:loadGems()});
 assert.ok(plans.every(p=>!(p.changes.skills?.groups??[]).some(g=>g.group===readBuild(null,exact).main_socket_group)));
 fs.rmSync(file);
});

test('a Mana pass cannot hide an unpaid ES or Life stream',()=>{
 const xml=fs.readFileSync(path.join(dbRoot,'fixtures/fireball-control.xml'),'utf8');
 const base={output:{ManaCost:10,ManaUnreserved:100,ManaRegenRecovery:30,ManaPerSecondCost:10,Speed:2,ESCost:0,ESPerSecondCost:40,EnergyShield:10,EnergyShieldRegenRecovery:0},unparsed_item_modifiers:[]};
 const c=evidenceChecks({xml,run:base,scenario:'sustained',context:{}});
 assert.equal(c.resources.status,'fail');assert.deepEqual(c.resources.uncovered_cost_resources,['es']);
 const paid=evidenceChecks({xml,run:{...base,output:{...base.output,EnergyShield:100,EnergyShieldRegenRecovery:45}},scenario:'sustained',context:{}});
 assert.equal(paid.resources.status,'pass');
});
