import test from 'node:test';
import assert from 'node:assert/strict';
import {trimTreeLeaves} from '../scripts/design-seed.mjs';

test('level adaptation preserves mana leech instead of deleting sustain by id order',()=>{
 const nodes=new Map([
  [1,{id:1,type:'normal',stats:['0.4% of Attack Damage Leeched as Mana'],links:new Set([0])}],
  [2,{id:2,type:'normal',stats:['10% increased Damage'],links:new Set([0])}],
 ]);
 assert.deepEqual(trimTreeLeaves({nodes},new Set([1,2]),1,{start:0}).map(n=>n.id),[2]);
 assert.deepEqual(trimTreeLeaves({nodes},new Set([1]),1,{start:0}),[]);
});
