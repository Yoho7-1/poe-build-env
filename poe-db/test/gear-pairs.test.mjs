import test from 'node:test';
import assert from 'node:assert/strict';
import {quiverProposals,interaction} from '../experiments/gear-pairs.mjs';
import {pairPlans} from '../scripts/design-equipment-pairs.mjs';
import {dbRoot} from '../scripts/workspace.mjs';
import path from 'node:path';

test('catalog pairs include single edits and joint alternatives, disabled for monetary budgets',()=>{
 const file=path.join(dbRoot,'fixtures/fireball-control.xml');
 const changes={replace_items:[{slot:'Weapon 1',text:'bow'},{slot:'Weapon 2',text:'Rarity: RARE\nItem\nSpike-Point Arrow Quiver'}]};
 const request={equipment_pairs:true,minimum_requirements:{ignite_dps:1}};
 assert.deepEqual(pairPlans(file,changes,{...request,budget:{amount:1}}),[]);
 assert.deepEqual(pairPlans(file,changes,{...request,constraints:{uniques:'none'}}),[]);
 const plans=pairPlans(file,changes,request);
 assert.ok(plans.some(p=>p.offhand&&!p.weapon));
 assert.equal(new Set(plans.filter(p=>p.offhand).map(p=>p.offhand.mods.find(m=>m.type.endsWith('Resistance'))?.type)).size,3);
 assert.ok(plans.every(p=>p.price===null&&p.acquisition==='unknown'));
});

test('factorial contrast measures the joint change, missing evaluations stay unknown',()=>{
 const rows={base:{damage:100},weapon:{damage:80},offhand:{damage:120},joint:{damage:140}};
 assert.equal(interaction(rows),40);
 rows.joint.damage=null;
 assert.equal(interaction(rows),null);
});
test('attack ailments retrieve legal dual multiplier candidates by mod pool and item level',()=>{
 for(const [key,type] of Object.entries({ignite_dps:'Fire',poison_dps:'Chaos',bleed_dps:'Physical'})){
  const [p]=quiverProposals('Spike-Point Arrow Quiver',key);
  assert.equal(p.mods.length,6);
  assert.ok(p.mods.some(m=>m.type===type+'DamageOverTimeMultiplierWithAttacks'));
  assert.ok(p.mods.some(m=>m.type==='GlobalDamageOverTimeMultiplierWithAttacks'));
  assert.equal(p.craft,'unknown');
  assert.equal(p.price,null);
 }
 assert.deepEqual(quiverProposals('Spike-Point Arrow Quiver','ignite_dps',1),[]);
 assert.deepEqual(quiverProposals('Spike-Point Arrow Quiver','hit_dps'),[]);
 assert.deepEqual(quiverProposals('Thicket Bow','bleed_dps'),[]);
});
