import test from 'node:test';
import assert from 'node:assert/strict';
import {buildState,mutateState,evidenceChecks,STATE_CHECKS} from '../scripts/design-state.mjs';
test('state changes invalidate checks and rejected mutation leaves original intact',()=>{
 const state=buildState({xml:'<PathOfBuilding><Build level="92" className="Witch" ascendClassName="Elementalist"/></PathOfBuilding>',scenario:{kind:'sustained'},versions:{pob:'pinned'}});
 const before=JSON.stringify(state);
 assert.throws(()=>mutateState(state,{scenario:{kind:'burst'}},()=>({valid:false})),/rejected/);
 assert.equal(JSON.stringify(state),before);
 const next=mutateState(state,{scenario:{kind:'burst'}},()=>({valid:true}));
 assert.notEqual(next.key,state.key);assert.equal(next.revision,1);
 assert.ok(STATE_CHECKS.every(k=>next.checks[k].status==='unknown'));
});
test('unparsed author drawbacks never label PoB numbers a lower bound',()=>{
 const xml='<PathOfBuilding><Build level="92" className="Witch" ascendClassName="Elementalist"/></PathOfBuilding>';
 const unknown=[{slot:'Weapon 2',line:'-1% Chance to Block Attack Damage for every 200 Fire Damage taken from Hits Recently',unparsed:'unmodelled drawback'}];
 const checks=evidenceChecks({xml,scenario:'sustained',context:{},authorItems:unknown,run:{output:{},unparsed_item_modifiers:unknown}});
 assert.equal(checks.items.author_unparsed,1);
 assert.equal(checks.items.effect_direction,'unknown');
 assert(!/lower bound/i.test(checks.items.basis));
 assert.match(checks.items.basis,/conditional/);
});
