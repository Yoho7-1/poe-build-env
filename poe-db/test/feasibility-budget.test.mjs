import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveredItem,deliveredGem,requiredEquipment,IDENTITY_SCHEMA} from '../scripts/delivered-identity.mjs';
import {marketContext} from '../scripts/market-context.mjs';
import {physicalSocketCheck,socketCapacity} from '../scripts/physical-sockets.mjs';
import {utilityPaymentWarnings} from '../scripts/build-feasibility.mjs';
import {quoteKit} from '../scripts/price-ledger.mjs';
import {quoteDraft,quoteRequests} from '../scripts/price-finalize.mjs';
import {deliveryGate,REQUIRED_DELIVERY_CHECKS} from '../scripts/build-feasibility.mjs';
import {rareAcquisition} from '../scripts/design-acquisition.mjs';

const now=Date.now(),date=new Date(now).toISOString();
const market={league:'SYNTHETIC',platform:'pc'};
function priced({quantity=1,currency='chaos',low=5,high=low,includes=['operations']}={}){
 const c={id:'item:Helmet',identity_schema:IDENTITY_SCHEMA,variant:deliveredItem('Rarity: NORMAL\nHubris Circlet').variant,quantity,includes};
 const q={...c,...{source:'SYNTHETIC observation',date,cost_class:'exact',currency,low,high},availability:{status:'confirmed',source:'SYNTHETIC acquisition',date,variant:c.variant,quantity,...market},price_evidence:{...market,scope:'delivered_variant',variant:c.variant,quantity,includes,currency,low,high,date,source:'SYNTHETIC delivered price'}};
 return {c,q,manifest:{schema:'poe-kit-manifest/2',components:[c],feasibility:{status:'pass'}},data:{schema:'poe-local-prices/2',...market,quotes:[q]},context:{...market,now,budgetChaos:10}};
}
test('XML input identity binds rolls/variant while ignoring indentation and XML ids',()=>{
 const a={id:'1',text:'Rarity: UNIQUE\nTest\nHubris Circlet\n+(50-100) to maximum Life',variant:'1',ModRange:{id:'1',range:'0.5'}};
 const b={...a,id:'99',text:'  Rarity: UNIQUE\r\n  Test\r\n Hubris Circlet\r\n +(50-100) to maximum Life  ',ModRange:{range:'0.50',id:'1'}};
 assert.equal(deliveredItem(a).variant,deliveredItem(b).variant);
 assert.notEqual(deliveredItem(a).variant,deliveredItem({...a,ModRange:{id:'1',range:'1'}}).variant);
 assert.notEqual(deliveredItem(a).variant,deliveredItem({...a,variant:'2'}).variant);
 const gem={name:'Enlighten',skill_id:'SupportEnlighten',gem_id:'Metadata/Items/Gems/SupportGemEnlighten',level:3,quality:0};
 assert.notEqual(deliveredGem(gem).variant,deliveredGem({...gem,level:4}).variant);
 assert.equal(deliveredGem(gem).variant,deliveredGem({...gem,index:2,enabled:false}).variant);
});
test('simultaneous copies and scenario-required swaps are distinct purchase obligations',()=>{
 const b={slots:new Map([['Ring 1','R'],['Ring 2','R'],['Weapon 1','W'],['Weapon 1 Swap','W'],['Weapon 2 Swap','X']]),slot_item_ids:new Map([['Ring 1','1'],['Ring 2','1'],['Weapon 1','2'],['Weapon 1 Swap','2'],['Weapon 2 Swap','3']])};
 const active=requiredEquipment(b);assert.equal(active.items.length,3);assert.equal(active.omitted.length,2);
 const swap=requiredEquipment(b,{requiredWeaponSets:[2]});assert.equal(swap.items.length,4);
 assert.equal(swap.items.find(r=>r.item_id==='2').slots.length,2);
});
test('market constraints cannot be silently replaced by quote or CLI context',()=>{
 assert.throws(()=>marketContext({request:{platform:'console'},data:market}),/Conflicting market platform/);
 assert.throws(()=>marketContext({request:{platform:'console'},platform:'pc'}),/Conflicting/);
 assert.equal(marketContext({request:{platform:null},data:market}).platform,'pc');
 assert.equal(marketContext().platform,null);
});
const colours=new Map([['Fireball','B'],['Enlighten','B'],['Determination','R'],['Grace','G']]);
const capacityOf=()=>({status:'pass',max:6});
function socketBuild(sockets,gems=['Fireball','Enlighten']){return {groups:[{index:1,slot:'Body Armour',enabled:true,gems:gems.map(name=>({name,enabled:true}))}],slots:new Map([['Body Armour','Rarity: NORMAL\nSimple Robe\nSockets: '+sockets]])};}
test('physical links and Enlighten need actual sockets; colours do not restrict gems since 3.29',()=>{
 assert.equal(physicalSocketCheck(socketBuild('B-B'),{colours,capacityOf}).status,'pass');
 // Corrupted: links and colours are fixed, a mismatch is a real failure.
 const corrupt=b=>{b.slots.set('Body Armour',b.slots.get('Body Armour')+'\nCorrupted');return b;};
 assert.equal(physicalSocketCheck(corrupt(socketBuild('B B')),{colours,capacityOf}).status,'fail');
 // 3.29: any gem fits any socket colour, even on a corrupted item (colour only adds quality).
 assert.equal(physicalSocketCheck(corrupt(socketBuild('R-R')),{colours,capacityOf}).status,'pass');
 // Not corrupted: recolouring/relinking is possible, its cost is not modelled -> unknown with the reason.
 const code=b=>physicalSocketCheck(b,{colours,capacityOf}).issues.map(i=>i.status+':'+i.code).join();
 assert.equal(code(socketBuild('R-R')),'');
 assert.equal(code(socketBuild('B B')),'unknown:socket_relink_required');
 // Since 3.29 colour never blocks a fit: a locked item with a wrong link layout fails on links only (audit #4).
 assert.equal(code(corrupt(socketBuild('B B'))),'fail:links_mismatch');
 assert.equal(code(socketBuild('B',['Fireball','Enlighten'])),'fail:physical_socket_capacity');
 assert.equal(physicalSocketCheck(socketBuild('W-B'),{colours,capacityOf}).status,'pass');
 assert.equal(physicalSocketCheck(socketBuild('B-B',['Unmodelled Gem']),{colours,capacityOf}).status,'unknown');
 // A group without supports needs no links; unknown support data keeps the stricter linked reading.
 const supports=new Set(['Enlighten']);
 assert.equal(physicalSocketCheck(socketBuild('R G',['Determination','Grace']),{colours,supports,capacityOf}).status,'pass');
 assert.equal(physicalSocketCheck(socketBuild('R G',['Determination','Grace']),{colours,capacityOf}).status,'unknown');
 assert.equal(physicalSocketCheck(corrupt(socketBuild('R G',['Determination','Grace'])),{colours,capacityOf}).status,'fail');
 assert.equal(physicalSocketCheck(corrupt(socketBuild('R G',['Determination','Grace'])),{colours,supports,capacityOf}).status,'pass');
 // Socket capacity base lookup: a magic item's base sits inside its name line; PoB may drop diacritics.
 assert.equal(socketCapacity('Rarity: MAGIC'+String.fromCharCode(10)+"Smouldering Goat's Horn of Ease").max,3);
 assert.equal(socketCapacity('Rarity: RARE'+String.fromCharCode(10)+'Glyph Mast'+String.fromCharCode(10)+'Maelstrom Staff').max,6);
 const noSlot=socketBuild('B-B');noSlot.groups[0].slot=null;
 assert.equal(physicalSocketCheck(noSlot,{colours,capacityOf}).status,'unknown');
});

test('utility payment warnings are expanded into every named active skill',()=>{
 const r=utilityPaymentWarnings(['You do not have enough Mana to use: Immortal Call, Enfeeble']);
 assert.deepEqual(r[0].skills,['Immortal Call','Enfeeble']);
});
test('complete v2 quote pays all copies and operations once; mutations invalidate evidence',()=>{
 const {c,q,manifest,data,context}=priced({quantity:2});
 assert.equal(quoteKit(manifest,data,context).status,'within_budget');
 assert.equal(quoteKit(manifest,data,context).exact_chaos.high,5); // total quote for two copies
 assert.equal(quoteKit(manifest,data,{...context,budgetChaos:4}).status,'over_budget');
 for(const change of [{quantity:1},{includes:[]},{price_evidence:null},{availability:{...q.availability,variant:'0'.repeat(64)}},{date:'2000-01-01'}])assert.equal(quoteKit(manifest,{...data,quotes:[{...q,...change}]},context).status,'unconfirmed');
 assert.equal(quoteKit({...manifest,components:[{...c,variant:'b'.repeat(64)}]},data,context).status,'unconfirmed');
 assert.equal(quoteKit(manifest,{...data,schema:'poe-local-prices/1'},context).status,'unconfirmed');
 assert.equal(quoteKit(manifest,{...data,quotes:[{...q,cost_class:'estimated'}]},context).status,'estimated');
 assert.equal(quoteKit({...manifest,feasibility:{status:'unknown'}},data,context).status,'unconfirmed');
 assert.equal(quoteKit({...manifest,components:[{...c,acquisition:{structural:{status:'fail'}}}]},data,context).status,'unconfirmed');
 assert.throws(()=>quoteKit(manifest,data,{...context,request:{budget:{amount:1,currency:'chaos'}}}),/Conflicting.*budgets/);
 assert.equal(quoteKit(manifest,data,{...context,budgetChaos:null,request:{budget:{amount:1,currency:'chaos'}}}).status,'over_budget');
 assert.equal(quoteKit(manifest,data,{...context,budgetChaos:null,request:{budget:{amount:100,currency:'divine'}}}).status,'unconfirmed');
});
test('Divine conversion is dated, confirmed, and bound to the same market',()=>{
 const {manifest,data,context}=priced({currency:'divine',low:2});
 data.conversion={from:'divine',to:'chaos',rate:100,confirmed:true,source:'SYNTHETIC rate',date,...market};
 assert.equal(quoteKit(manifest,data,{...context,budgetChaos:201}).exact_chaos.high,200);
 assert.equal(quoteKit(manifest,{...data,conversion:{...data.conversion,platform:'console'}},context).status,'unconfirmed');
 assert.equal(quoteKit(manifest,{...data,conversion:{...data.conversion,code:'inconsistent_currency_conversion'}},context).status,'unconfirmed');
});
test('draft references never become delivered observations by confirming availability',()=>{
 const {c}=priced();
 const doc={market,requests:[{...c,market_reference:{scope:'market_reference',cost_class:'estimated',snapshot_cost_class:'exact',chaos:1,...market,date,source:'SYNTHETIC category'}}]};
 const draft=quoteDraft(doc,market);assert.equal(draft.quotes.length,0);assert.equal(draft.requests[0].price_evidence,null);
 assert.equal(draft.requests[0].required_evidence.quantity,1);
 const missing=quoteRequests([{index:0,ledger:{components:[{...c,cost_class:'unknown',reasons:['quote_date_outside_window']}]}}]);
 assert.deepEqual(missing.requests[0].reasons,['quote_date_outside_window']);
});
test('known acquisition failures and uncovered special acquisition remain different',()=>{
 const helmet=['Rarity: RARE','SYNTHETIC','Hubris Circlet','Item Level: 84','Implicits: 0','+107 to maximum Life','+39% to Fire Resistance'].join('\n');
 const fractured=rareAcquisition(helmet.replace('+107','{fractured}+107'));
 assert.equal(fractured.complete,false);assert.equal(fractured.structural.status,'pass');assert.equal(fractured.acquisition.status,'unknown');
 assert(fractured.operations.some(o=>o.fractured));
 const impossible=rareAcquisition(helmet.replace('Item Level: 84','Item Level: 1'));
 assert.equal(impossible.structural.status,'fail');
 const groups=rareAcquisition(helmet+'\n+20% to Fire Resistance');
 assert.notEqual(groups.structural.status,'pass');
});
test('delivery gate never certifies failed checks, missing checks or partial exports',()=>{
 const request={budget:{amount:10,currency:'chaos'}},state={validation:{valid:true,mechanics:{checks:[{id:'control',status:'not_applicable'}]}},checks:Object.fromEntries(REQUIRED_DELIVERY_CHECKS.map(k=>[k,{status:'pass'}]))},ledger={status:'within_budget'};
 assert.equal(deliveryGate({state,ledger,request}).certified,true);
 assert.equal(deliveryGate({state,ledger,request,partial:true}).eligible,false);
 assert.equal(deliveryGate({state:{...state,checks:{items:{status:'fail'}}},ledger,request}).eligible,false);
 assert.equal(deliveryGate({state:{...state,checks:{items:{status:'unknown'}}},ledger,request}).certified,false);
 assert.equal(deliveryGate({state,ledger:{status:'unconfirmed'},request}).eligible,false);
 assert.equal(deliveryGate({state:{...state,checks:{}},ledger,request}).certified,false);
 assert.equal(deliveryGate({state,ledger:null,request:null}).certified,false);
});

test('mechanical unknown cannot certify all-pass upper checks and priced null budget stays eligible',()=>{const state={validation:{valid:true,mechanics:{checks:[{id:'uptime',status:'unknown'}]}},checks:Object.fromEntries(REQUIRED_DELIVERY_CHECKS.map(k=>[k,{status:'pass'}]))};const gate=deliveryGate({state,ledger:{status:'priced'},request:{budget:null}});assert.equal(gate.eligible,true);assert.equal(gate.certified,false);assert.deepEqual(gate.unknown_checks,['mechanics:uptime']);state.validation.mechanics.checks[0].status='fail';assert.equal(deliveryGate({state,ledger:{status:'priced'}}).admissible,false);});
