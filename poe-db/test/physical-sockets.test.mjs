import test from 'node:test';
import assert from 'node:assert/strict';
import {physicalSocketCheck,typeExpressionMatches,canSupport} from '../scripts/physical-sockets.mjs';

// Synthetic gem data: no database. Rules mirror support_gem allowed/excluded type expressions.
const colours=new Map(['Precision','Arrogance','War Banner','More Duration','Flesh and Stone','Enlighten','Molten Shell','Shield Charge','Faster Attacks','Frostblink','Cyclone','Efficacy'].map(n=>[n,'R']));
const supports=new Set(['Arrogance','More Duration','Enlighten','Faster Attacks','Efficacy']);
const act=(name,types)=>[name,[{name,support:false,types,minion_types:null,allowed:null,excluded:null,added:[],secondary:null}]];
const sup=(name,allowed,excluded=null)=>[name,[{name:name+' Support',support:true,types:null,minion_types:null,allowed,excluded,added:[],secondary:null}]];
const rules=new Map([
 act('Precision',['Spell','Buff','HasReservation','Aura']),act('War Banner',['Buff','Spell','Duration','Aura','Banner']),
 act('Flesh and Stone',['Spell','Buff','HasReservation','Aura']),act('Molten Shell',['Spell','Duration','Guard']),
 act('Shield Charge',['Attack','Movement','Melee']),act('Frostblink',['Spell','Duration','Movement']),act('Cyclone',['Attack','Melee','Channel']),
 sup('Arrogance',['HasReservation'],['Blessing']),sup('More Duration',['Duration']),sup('Enlighten',null,['SkillGrantedBySupport']),
 sup('Faster Attacks',['Attack']),sup('Efficacy',['Spell','Attack','OR'])]);
const capacityOf=()=>({status:'pass',max:6});
const item=(base,sockets,extra='')=>`Rarity: RARE\nX\n${base}\nSockets: ${sockets}${extra?'\n'+extra:''}`;
const grp=(index,slot,names)=>({index,slot,enabled:true,gems:names.map(name=>({name,enabled:true}))});
const check=(groups,slots,opts={})=>physicalSocketCheck({groups,slots:new Map(slots)},{colours,supports,rules,capacityOf,...opts});

test('type expressions follow PoB RPN semantics',()=>{
 const t=new Set(['Spell','Duration']);
 assert.equal(typeExpressionMatches(['Attack','Spell','OR'],t),true);
 assert.equal(typeExpressionMatches(['Attack','Spell','AND'],t),false);
 assert.equal(typeExpressionMatches(['Attack','NOT'],t),true);
 assert.equal(canSupport(rules.get('More Duration')[0],rules.get('Precision')[0]),false);
 assert.equal(canSupport(rules.get('Arrogance')[0],rules.get('Precision')[0]),true);
});

test('two linked groups share one link only when neither group supports the other',()=>{
 // Arrogance needs HasReservation (War Banner lacks it); More Duration needs Duration (Precision lacks it).
 const r=check([grp(1,'Gloves',['Precision','Arrogance']),grp(2,'Gloves',['War Banner','More Duration'])],[['Gloves',item('Leviathan Gauntlets','R-R-R-R')]]);
 assert.equal(r.status,'pass');assert(r.assignments.every(a=>a.shared_link));
 // Cross-support: Efficacy would also support Frostblink -> unknown with the pairs named.
 const x=check([grp(1,'Body Armour',['Cyclone','Efficacy']),grp(2,'Body Armour',['Frostblink'])],[['Body Armour',item('Glorious Plate','R-R-R')]]);
 assert.equal(x.status,'unknown');assert.equal(x.issues[0].code,'shared_link_cross_support');
 assert.deepEqual(x.issues[0].pairs,[{support:'Efficacy',gem:'Frostblink'}]);
 // Separate components still preferred and unchanged.
 assert.equal(check([grp(1,'Body Armour',['Cyclone','Efficacy']),grp(2,'Body Armour',['Frostblink'])],[['Body Armour',item('Glorious Plate','R-R R')]]).status,'pass');
 // Without rule data a shared link is never certified.
 assert.equal(check([grp(1,'Gloves',['Precision','Arrogance']),grp(2,'Gloves',['War Banner','More Duration'])],[['Gloves',item('Leviathan Gauntlets','R-R-R-R')]],{rules:null}).status,'unknown');
});

test('Enlighten reaching a free gem in its link is cost-only and reported',()=>{
 const r=check([grp(1,'Boots',['Flesh and Stone','Enlighten']),grp(2,'Boots',['Molten Shell'])],[['Boots',item('Leviathan Greaves','R-R-R-R')]]);
 assert.equal(r.status,'pass');assert.deepEqual(r.notes[0].pairs,[{support:'Enlighten',gem:'Molten Shell'}]);
});

test('a group without a slot is placed only where sockets, links and modifiers allow it',()=>{
 const g=[grp(1,'Body Armour',['Cyclone','Efficacy','Frostblink']),{...grp(2,null,['Shield Charge','Faster Attacks'])}];
 const slots=[['Body Armour',item('Glorious Plate','R-R-R')],['Weapon 1',item('Despot Axe','R-R','+1 to Level of Socketed Gems')],['Helmet',item('Giantslayer Helmet','R-R-R-R')],['Gloves',item('Leviathan Gauntlets','R R R R')],['Boots',item('Leviathan Greaves','R-R-R-R')],['Weapon 2',item('Titanium Spirit Shield','R-R-R')]];
 const r=check(g,slots);
 assert.equal(r.status,'pass');assert.equal(r.placements[0].slot,'Weapon 2');
 assert(r.assignments.find(a=>a.group===2).inferred_slot);
 // Only a socketed-modifier weapon and unlinked gloves remain: no provable place -> unknown with what was tried.
 const tight=check(g,slots.filter(([s])=>!['Weapon 2','Helmet','Boots'].includes(s)));
 assert.equal(tight.status,'unknown');assert.equal(tight.issues[0].code,'unassigned_skill_group');
 assert(tight.issues[0].tried.some(t=>t.reason==='socketed_modifiers'));
 // Every socketed gear slot holds a full item: no room by count -> fail.
 const full=[['Body Armour',item('Glorious Plate','R-R-R')],['Weapon 1',item('Despot Axe','R')],['Weapon 2',item('Titanium Spirit Shield','R')],['Helmet',item('Giantslayer Helmet','R')],['Gloves',item('Leviathan Gauntlets','R')],['Boots',item('Leviathan Greaves','R')]];
 const used=[grp(1,'Body Armour',['Cyclone','Efficacy','Frostblink']),...['Weapon 1','Weapon 2','Helmet','Gloves','Boots'].map((s,i)=>grp(3+i,s,['Precision'])),grp(2,null,['Shield Charge','Faster Attacks'])];
 const f=check(used,full);assert.equal(f.status,'fail');assert.equal(f.issues[0].code,'unassigned_skill_group_no_room');
 // Rule data unavailable: placement is not attempted.
 assert.equal(check(g,slots,{rules:null}).issues[0].reason,'support_type_data_unavailable');
});
