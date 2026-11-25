import test from 'node:test';
import assert from 'node:assert/strict';
import {buildState,mutateState,STATE_CHECKS} from '../scripts/design-state.mjs';
test('state changes invalidate checks and rejected mutation leaves original intact',()=>{
 const state=buildState({xml:'<PathOfBuilding><Build level="92" className="Witch" ascendClassName="Elementalist"/></PathOfBuilding>',scenario:{kind:'sustained'},versions:{pob:'pinned'}});
 const before=JSON.stringify(state);
 assert.throws(()=>mutateState(state,{scenario:{kind:'burst'}},()=>({valid:false})),/rejected/);
 assert.equal(JSON.stringify(state),before);
 const next=mutateState(state,{scenario:{kind:'burst'}},()=>({valid:true}));
 assert.notEqual(next.key,state.key);assert.equal(next.revision,1);
 assert.ok(STATE_CHECKS.every(k=>next.checks[k].status==='unknown'));
});
