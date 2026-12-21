import test from 'node:test';
import assert from 'node:assert/strict';
import {conservativeProviderConfig,withoutCustomModifierBlocks} from '../scripts/provider-contract.mjs';

test('provider intervention removes engine defaults as well as XML assumptions',()=>{
  const config={conditionSacrificeMinion:true,raiseSpectreEnableBuffs:true,summonElementalRelicEnableAngerAura:true,infusedChannellingInfusion:true,multiplierWitheredStackCount:15,customMods:'100% more Damage',enemyIsBoss:'Pinnacle',resistancePenalty:-60};
  const out=conservativeProviderConfig(config,new Set(Object.keys(config)));
  assert.equal(out.conditionSacrificeMinion,false);
  assert.equal(out.raiseSpectreEnableBuffs,false);
  assert.equal(out.summonElementalRelicEnableAngerAura,false);
  assert.equal(out.infusedChannellingInfusion,false);
  assert.equal(out.multiplierWitheredStackCount,0);
  assert.equal(out.customMods,'');
  assert.equal(out.enemyIsBoss,undefined);
  assert.equal(out.resistancePenalty,undefined);
  assert.deepEqual(conservativeProviderConfig(config,new Set()),{});
});

test('custom modifier blocks cannot survive through PoB customMods fallback',()=>{
  const xml='<Config><CustomModifierBlock enabled="true">100% more Damage</CustomModifierBlock><Input name="enemyIsBoss" string="Pinnacle"/><CustomModifierBlock title="empty"/></Config>';
  assert.equal(withoutCustomModifierBlocks(xml),'<Config><Input name="enemyIsBoss" string="Pinnacle"/></Config>');
});
