import test from 'node:test';import assert from 'node:assert/strict';
import {authorActionIdentity} from '../scripts/design-generate.mjs';
const group={index:1,gems:[{name:'Vaal Fireball',skill_id:'VaalFireball',enabled:true,level:18,quality:0}]};
const target={id:'Fireball',name:'Fireball'};
const run=id=>({active_skills:[{main:true,group:1,id}]});
test('pinned Vaal secondary relation preserves supports only for actual base action',()=>{
 const r=authorActionIdentity(group,target,run('Fireball'));assert.equal(r.relation,'vaal_secondary');assert.equal(r.gems[0].name,'Fireball');
 for(const id of ['VaalFireball',null])assert.equal(authorActionIdentity(group,target,run(id)).same_action,false);
 assert.equal(authorActionIdentity(group,{id:'FireballAltX',name:'Fireball of Radiation'},run('FireballAltX')).same_action,false);
 assert.equal(authorActionIdentity({...group,gems:[{...group.gems[0],enabled:false}]},target,run('Fireball')).same_action,false);
});
