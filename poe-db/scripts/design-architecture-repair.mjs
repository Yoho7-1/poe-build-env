// Bounded alternatives over an exact seed, with the damage link preserved.
// Every replacement comes from the legal local item pool; no author modifier is silently deleted.
import {readBuild,pobUniques,uniqueItemText} from './analysis-candidates.mjs';
import {itemKit,ordinaryJewelTexts,pickMods} from './design-kit.mjs';
import {buildItem,itemPool,catalog} from './item-builder.mjs';
import {socketedItemText} from './design-sockets.mjs';
import {kitUnparsed} from './design-state.mjs';
import {resourceModel} from './analysis-core.mjs';
import {loadTree,rootsFor,allocationRoutes} from './tree-graph.mjs';
import {trimTreeLeaves} from './design-seed.mjs';
import {axesFor,damageTypesOf} from './design-blueprint.mjs';
import {inspectFeasibility} from './build-feasibility.mjs';

function spellStaff(gem){
 const cat=catalog(),base=[...cat.bases.values()].find(b=>b.name==='Eclipse Staff')?.id;
 if(!base)return null;
 const pool=itemPool({base,item_level:84,tiers:20,limit:500},cat).types;
 const picked=pickMods(pool,['spell_type','spell_gem','dot_type','dot_global','cast_speed','mana_regen'],{T:damageTypesOf(gem)[0]??'Physical',attr:'Intelligence'});
 const r=buildItem({base,item_level:84,rarity:'rare',roll:'mid',mods:picked.mods.map(m=>m.id)},cat);
 return r.legal&&!r.hypothetical?r.text:null;
}
export function modelledItemAlternative({xml,run,gem}){
 const feasibility=inspectFeasibility(xml),b=readBuild(null,xml),unparsed=[
  ...kitUnparsed(run.unparsed_item_modifiers),
  ...feasibility.items.filter(i=>i.status==='fail').map(i=>({slot:i.slot})),
  // A unique can pass item legality while still forbidding sockets. Treat that
  // physical failure as a replaceable item input for architecture repair.
  ...(feasibility.sockets?.issues ?? []).flatMap(i => {
    const slots = i.slot ? [i.slot] : i.code === 'unassigned_skill_group' ? (i.tried ?? []).filter(t=>t.reason==='no_sockets' && t.slot).map(t=>t.slot) : [];
    return (i.status==='fail' || slots.length) ? slots.map(slot=>({slot})) : [];
  })
 ];
 if(!unparsed.length)return {replace_items:[],jewels:[]};
 const minion=run.main_skill?.minion===true,kit=itemKit({attr:b.class==='Duelist'?'str':'int',family:minion?'minion':'caster',damageTypes:damageTypesOf(gem),form:minion?'minion':'spell_hit',manaRegen:true});
 const templates=new Map(kit.replace_items.map(i=>[i.slot,i])),slots=new Set(),nodes=new Set();
 for(const u of unparsed){const j=/^Jewel (\d+)$/.exec(u.slot??'');if(j)nodes.add(Number(j[1]));else if(/^Belt Abyssal Socket/.test(u.slot??''))slots.add('Belt');else if(b.slots.has(u.slot))slots.add(u.slot);else return null;}
 const replace_items=[];
 for(const slot of slots){let text=templates.get(slot)?.text;if(!text)return null;
  const sockets=/^Sockets: (.+)$/m.exec(b.slots.get(slot))?.[1];
  // A six-socket staff must stay two-handed; the caster kit's one-handed wand is not a substitute.
  if(slot==='Weapon 1'&&sockets?.replace(/[^RGBWAD]/g,'').length>3){text=spellStaff(gem);if(!text)return null;}
  if(sockets)text=socketedItemText(text,sockets);
  replace_items.push({...templates.get(slot),text});
 }
 const texts=nodes.size?ordinaryJewelTexts(axesFor(gem),minion?'minion':'caster'):[];
 if(nodes.size&&!texts.length)return null;
 return {replace_items,jewels:[...nodes].map(node=>({node,text:texts[0].text}))};
}
function conservativeUtility(b,gems){
 const db=new Map([...gems.values()].map(g=>[g.name,g]));
 const groups=[];
 const curses=b.groups.filter(g=>g.enabled&&!g.source&&g.index!==b.main_socket_group&&g.gems.some(x=>x.enabled&&db.get(x.name)?.types?.includes('AppliesCurse')));
 const all=curses.flatMap(g=>g.gems.filter(x=>x.enabled&&db.get(x.name)?.types?.includes('AppliesCurse')).map(x=>({g,x})));
 const one=all.find(x=>x.g.gems.length===1)??all[0];
 for(const g of b.groups.filter(g=>g.enabled&&!g.source&&g.index!==b.main_socket_group)){
  if(g.gems.some(x=>['Animate Guardian','Raise Spectre'].includes(x.name))){groups.push({group:g.index,enabled:false});continue;}
  const degen=g.gems.filter(x=>/^Righteous Fire/.test(x.name)||x.name==='Blood Rage');
  if(degen.length){groups.push(degen.length===g.gems.length?{group:g.index,enabled:false}:{group:g.index,remove_gems:degen.map(x=>x.index)});continue;}
  if(all.length>1&&curses.includes(g))groups.push(g!==one?.g?{group:g.index,enabled:false}:{group:g.index,replace_gems:[{gem:1,name:one.x.name,level:one.x.level,quality:one.x.quality}],remove_gems:g.gems.slice(1).map(x=>x.index)});
 }
 return groups;
}
function regenerationChanges(b,gem,gems,selfDegen=null){
 const cat=catalog(),base=[...cat.bases.values()].find(b=>b.name==='Amethyst Ring')?.id;
 const types=itemPool({base,item_level:84,tiers:20,limit:500},cat).types;
 const recoveryIntent=selfDegen==='life'?'life_regen':'mana_regen';
 const replace_items=[['Ring 1',['life','attr_str','attr_dex',recoveryIntent,'life_regen']],['Ring 2',['life','attr_int',recoveryIntent,'life_regen','res_fire']]].map(([slot,intents])=>{
  const picked=pickMods(types,intents,{T:damageTypesOf(gem)[0]??'Physical',attr:'Intelligence'},1);
  const item=buildItem({base,item_level:84,rarity:'rare',roll:'mid',mods:picked.mods.map(m=>m.id)},cat);
  if(!item.legal||item.hypothetical)throw Error('Resource ring failed item legality');
  return {slot,text:item.text};
 });
 const raw=pobUniques().get("Atziri's Foible")?.[0];if(!raw)return null;
 replace_items.push({slot:'Amulet',text:uniqueItemText(raw.raw,raw.current?.[0]?.index??null)});
 const db=new Map([...gems.values()].map(g=>[g.name,g]));
 const group=b.groups.filter(g=>g.enabled&&!g.source&&g.index!==b.main_socket_group&&g.gems.some(x=>db.get(x.name)?.types?.includes('HasReservation'))).sort((a,b)=>b.gems.filter(x=>db.get(x.name)?.types?.includes('HasReservation')).length-a.gems.filter(x=>db.get(x.name)?.types?.includes('HasReservation')).length)[0];
 if(!group)return null;
 const reserving=group.gems.filter(x=>db.get(x.name)?.types?.includes('HasReservation'));
 const recoveryAura=selfDegen==='life'?'Vitality':'Clarity';
 return {replace_items,group:{group:group.index,replace_gems:[{gem:reserving[0].index,name:recoveryAura,level:20,quality:20}],remove_gems:reserving.slice(1).map(g=>g.index)}};
}
function recoveryTree(b,run,selfDegen=null){
 const t=loadTree(),cls=t.classes.find(c=>c.name===b.class),a=new Set([...b.allocated].map(Number));if(!cls)return null;
 // Righteous Fire style life degen needs life regeneration. Zealot's Oath and
 // Eldritch Battery move the pool and cannot repair that deficit.
 const wanted=selfDegen==='life'?[30302]:[63425];if(selfDegen!=='life'&&!(run.output.ESPerSecondCost>0))wanted.push(56075);
 const added=[];
 for(const node of wanted.filter(n=>!a.has(n))){const route=allocationRoutes(t,rootsFor(t,cls,a),a).path(node);if(!route.length)return null;for(const id of route){if(!a.has(id)){a.add(id);added.push(id);}}}
 const costMasteries=b.masteries.filter(m=>(t.nodes.get(m.node)?.mastery_effects??[]).find(e=>e.effect===m.effect)?.stats.some(s=>/Skills Cost Life instead/.test(s))).map(m=>m.node);
 costMasteries.forEach(n=>a.delete(n));
 const excess=Math.max(0,(run.budget?.passive_used??0)+added.length-costMasteries.length-(run.budget?.passive_available??0));
 const keep=new Set([...b.jewels.keys(),...added,...wanted]);
 const trim=trimTreeLeaves(t,a,excess,{start:cls.start,keep});if(trim.length<excess)return null;
 return {deallocate:[...costMasteries,...trim.map(n=>n.id)],allocate:wanted.filter(n=>!b.allocated.has(String(n)))};
}
export function architectureRepairPlans({xml,run,gem,gems,request={},resourceFailure=false,selfDegen=null}){
 const b=readBuild(null,xml),model=resourceModel(run.output),items=modelledItemAlternative({xml,run,gem});
 if(!items)return [];
 const numericUnknown=items.replace_items.length+items.jewels.length>0;
 const rawDeficit=['mana','life','es'].some(k=>model[k]?.cost_per_s>0&&model[k].net<0),deficit=rawDeficit||resourceFailure;
 const recoveryResource=selfDegen??(model.life?.net<0?'life':model.es?.cost_per_s>0&&model.es?.net<0?'es':null);
 if(!numericUnknown&&!deficit)return [];
 const utility=conservativeUtility(b,gems),base={...items,config:{raiseSpectreEnableBuffs:false,raiseSpectreEnableCurses:false},skills:{groups:utility}};
 const plans=[];
 // When a self-degen is the reason for rejection, a substitution-only plan
 // cannot pass. Spend the bounded repair slots on recovery alternatives.
 if(!rawDeficit&&!selfDegen)plans.push({kind:'modelled_item_substitution',changes:base});
 // A self-degen failure has no skill cost, so it may be absent from the
 // ordinary mana/ES branches. Still reserve a recovery repair for it.
 // A life-cost skill can fail without the separate self-degen marker. Treat a
 // negative life stream as a recovery repair target as well, otherwise
 // Exsanguinate-style costs leave the architecture repair list empty.
 if(recoveryResource==='life'||recoveryResource==='es'||model.es.cost_per_s>0||model.mana.net<0){
  const tree=recoveryTree(b,run,recoveryResource);
  if(tree){const groups=[...utility];for(const g of b.groups.filter(g=>g.enabled&&!g.source&&g.index!==b.main_socket_group&&!utility.some(u=>u.group===g.index))){const rf=g.gems.filter(x=>/^Righteous Fire/.test(x.name));if(rf.length)groups.push(rf.length===g.gems.length?{group:g.index,enabled:false}:{group:g.index,remove_gems:rf.map(g=>g.index)});}
   plans.push({kind:'regeneration_to_es',changes:{...base,tree,skills:{groups}}});}
 }
 if(request.constraints?.uniques!=='rares_only_prototype'&&(recoveryResource==='life'||recoveryResource==='es'||model.mana.net<0||model.es.net<0)){const regen=regenerationChanges(b,gem,gems,recoveryResource);if(regen){const bySlot=new Map(base.replace_items.map(x=>[x.slot,x]));regen.replace_items.forEach(x=>bySlot.set(x.slot,x));const eb=b.allocated.has('56075')?{tree:{deallocate:[56075]}}:{};const rt=recoveryTree(b,run,recoveryResource);plans.push({kind:'regeneration_items_and_aura',changes:{...base,...eb,...(rt?{tree:rt}:{}),replace_items:[...bySlot.values()],skills:{groups:[...utility.filter(x=>x.group!==regen.group.group),regen.group]}}});}}
 return plans.slice(0,2);
}
