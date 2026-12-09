import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyImplicit, explicitSource, itemLegality } from '../scripts/item-legality.mjs';
import { summarizeItemLegality, reasonClass, deliveredXmlFiles, itemSetInventory, summarizeInactiveSets } from '../scripts/item-legality-report.mjs';
import { rareLegality, feasibilityFailures, inspectFeasibility } from '../scripts/build-feasibility.mjs';
import { rareAcquisition } from '../scripts/design-acquisition.mjs';

const cacheReady = fs.existsSync(fileURLToPath(new URL('../cache/knowledge/mods.json', import.meta.url)));
let catalog = null;
const cat = async () => catalog ??= (await import('../experiments/craft-lab/v2/catalog.mjs')).loadCatalog();
const legality = text => rareLegality(text, rareAcquisition(text, { slot: 'Ring 1' }));

test('legacy base implicit range is unavailable_in_league and a delivery failure, not unknown or pass', { skip: !cacheReady }, () => {
  const l = legality('Rarity: RARE\nL\nAmethyst Ring\nItem Level: 84\nImplicits: 1\n{range:1}+(17-23)% to Chaos Resistance\n+70 to maximum Life');
  assert.equal(l.status, 'unavailable_in_league');
  assert.deepEqual(l.unavailable, ['legacy_base_implicit_range:ChaosResistImplicitRing1']);
  const failures = feasibilityFailures({ items: [{ slot: 'Ring 1', status: 'fail', legality_status: l.status, reasons: l.reasons }], sockets: { issues: [] } });
  assert.deepEqual(failures.map(f => f.code), ['item_unavailable_in_league']);
});

test('a clean rare passes; a corrupted ring with a spawnable Vaal implicit passes; unverified sources stay unknown', { skip: !cacheReady }, () => {
  assert.equal(legality('Rarity: RARE\nC\nAmethyst Ring\nItem Level: 84\nImplicits: 1\n+15% to Chaos Resistance\n+70 to maximum Life').status, 'pass');
  assert.equal(legality('Rarity: RARE\nC\nAmethyst Ring\nItem Level: 84\nImplicits: 1\n+23% to Chaos Resistance\n+70 to maximum Life\nCorrupted').status, 'pass');
  const heist = legality('Rarity: RARE\nH\nAmethyst Ring\nItem Level: 84\nImplicits: 2\n{crafted}8% increased Explicit Defence Modifier magnitudes\n+15% to Chaos Resistance\n+70 to maximum Life');
  assert.notEqual(heist.status, 'pass');
});

test('Ornate Quiver (unique_only base in 3.30) is unavailable; other appraisal failures stay unknown', { skip: !cacheReady }, async () => {
  const c = await cat();
  const quiver = rareAcquisition('Rarity: RARE\nQ\nOrnate Quiver\nImplicits: 0\n+70 to maximum Life', { slot: 'Weapon 2' });
  assert.equal(itemLegality(quiver, null, c).status, 'unavailable_in_league');
  assert.deepEqual(itemLegality(quiver, null, c).unavailable, ['base_not_released:unique_only:Ornate Quiver']);
  assert.equal(itemLegality({ reasons: ['appraise_failed: boom'] }, null, c).status, 'unknown');
});

test('implicit sources: synthesis is legacy; unique and mutated modifiers stay unknown; Heist/Harvest follow SOURCE_VERDICTS_3_30', { skip: !cacheReady }, async () => {
  const c = await cat(), base = c.bases.get('Metadata/Items/Rings/Ring10'), tags = new Set(base.tags);
  const of = (id, b = base) => classifyImplicit(c, { base: b, tags: new Set(b.tags), row: { id, from_base: false } });
  assert.equal(of('SynthesisImplicitDamageWhileLeechingMana2_').availability, 'unavailable_in_league');
  assert.equal(of('IncreasedLifeUniqueQuiver21').availability, 'unknown');
  // Weapon Heist/Harvest enchants: available on a weapon, impossible on a ring.
  const wand = [...c.bases.values()].find(b => b.item_class === 'Wand');
  for (const id of ['WeaponEnchantmentHeistPhysicalEffect1', 'HarvestAlternateWeaponQualityElementalDamagePercent']) {
    assert.equal(of(id, wand).availability, 'available', id);
    assert.equal(of(id).availability, 'unavailable_in_league', id);
  }
  assert.match(of('WeaponEnchantmentHeistPhysicalEffectWhiteSockets1_', wand).reason, /^heist_enchant_removed_3_29:/);
  const mutated = [...c.mods.keys()].find(id => /^MutatedUnique/.test(id));
  assert.match(of(mutated).reason, /^unique_modifier_on_rare:/);
});

test('mods outside the base pool are proven by essence or fossil only on their item class', { skip: !cacheReady }, async () => {
  const c = await cat();
  assert.equal(explicitSource(c, { base: { item_class: 'Helmet' }, tags: new Set(['helmet']), modId: 'ManaReservationEfficiencyEssence7' }), 'essence');
  assert.equal(explicitSource(c, { base: { item_class: 'Ring' }, tags: new Set(['ring']), modId: 'ManaReservationEfficiencyEssence7' }), null);
  assert.equal(explicitSource(c, { base: { item_class: 'Helmet' }, tags: new Set(['helmet']), modId: 'DelveAbyssJewelSocket1' }), 'fossil');
  assert.equal(explicitSource(c, { base: { item_class: 'Ring' }, tags: new Set(['ring']), modId: 'DelveAbyssJewelSocket1' }), null);
});

test('unknown never becomes pass: an acquisition unknown without line sources stays unknown, a failure stays fail', () => {
  const appraisal = { item: { item_class: 'Ring' }, legality: { tags: [], implicits: [], enchants: [], unmatched_implicits: [], unmatched_mods: [] } };
  const fake = { mods: new Map(), essences: new Map(), fossils: new Map(), bases: new Map(), allBases: new Map() };
  assert.equal(itemLegality({ structural: { status: 'unknown', reasons: ['ambiguous_mod_grouping'], failures: [] } }, appraisal, fake).status, 'unknown');
  assert.equal(itemLegality({ structural: { status: 'fail', reasons: ['too_many_prefixes'], failures: ['too_many_prefixes'] } }, appraisal, fake).status, 'fail');
  assert.equal(itemLegality({ structural: { status: 'pass', reasons: [], failures: [] } }, appraisal, fake).status, 'pass');
});

test('report counts rare statuses and cause classes per item without manual counting', () => {
  const item = (status, reasons, legality_status = status) => ({ status: legality_status === 'unavailable_in_league' ? 'fail' : status, legality_status, reasons, acquisition: {} });
  const r = summarizeItemLegality([
    { task: 'a', feasibility: { items: [item('pass', []), item('unknown', ['unmatched_explicit:text_not_in_3_30', 'not_in_base_pool:X1']), { status: 'pass', reasons: [] }] } },
    { task: 'b', feasibility: { items: [item('fail', ['legacy_base_implicit_range:R'], 'unavailable_in_league'), item('unknown', ['not_in_base_pool:X2'])] } },
  ]);
  assert.equal(r.rare_items, 4, 'items without an acquisition record (non-rare) are not counted');
  assert.deepEqual(r.rare, { pass: 1, unknown: 2, unavailable_in_league: 1, fail: 0 });
  assert.deepEqual(r.causes.not_in_base_pool, { items: 2, sole: 1, statuses: { pass: 0, unknown: 2, unavailable_in_league: 0, fail: 0 } });
  assert.equal(r.causes['unmatched_explicit:text_not_in_3_30'].items, 1);
  assert.equal(r.causes.legacy_base_implicit_range.sole, 1);
  assert.deepEqual(r.tasks_items_status, { unknown: 1, fail: 1 });
  assert.equal(reasonClass('appraise_failed: Unknown base "X"'), 'appraise_failed');
  assert.equal(reasonClass('implicit_source_unverified_3_30:heist_enchant:Id'), 'implicit_source_unverified_3_30:heist_enchant');
});

test('delivered XML files: scoreboard tasks/<task>/prototype.xml and delivery <task>/imported.xml', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'legality-'));
  fs.mkdirSync(path.join(dir, 'tasks', 'b'), { recursive: true }); fs.mkdirSync(path.join(dir, 'tasks', 'a'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks', 'b', 'prototype.xml'), '<x/>'); fs.writeFileSync(path.join(dir, 'tasks', 'a', 'prototype.xml'), '<x/>');
  assert.deepEqual(deliveredXmlFiles(dir).map(r => r.task), ['a', 'b']);
  const delivery = fs.mkdtempSync(path.join(os.tmpdir(), 'legality-'));
  fs.mkdirSync(path.join(delivery, 't')); fs.writeFileSync(path.join(delivery, 't', 'imported.xml'), '<x/>'); fs.writeFileSync(path.join(delivery, 'manifest.json'), '{}');
  assert.deepEqual(deliveredXmlFiles(delivery).map(r => [r.task, path.basename(r.file)]), [['t', 'imported.xml']]);
});

// ---------- wave 1
test('veiled mods are a source only where they spawn; boots with a veiled hybrid pass, a wrong-class lab enchant is unavailable', { skip: !cacheReady }, async () => {
  const c = await cat();
  const boots = c => explicitSource(c, { base: { item_class: 'Boots' }, tags: new Set(['boots', 'str_armour', 'armour', 'default']), modId: 'JunMasterVeiledMovementVelocityAndMovementVelocityIfNotHitRecently' });
  assert.equal(boots(c), 'veiled');
  assert.equal(explicitSource(c, { base: { item_class: 'Ring' }, tags: new Set(['ring', 'default']), modId: 'JunMasterVeiledMovementVelocityAndMovementVelocityIfNotHitRecently' }), null);
  const pass = rareLegality(...withAcq("Rarity: RARE\nV\nLegion Boots\nItem Level: 84\nImplicits: 0\n+70 to maximum Life\n27% increased Movement Speed\n10% increased Movement Speed if you haven't been Hit Recently\n+40% to Cold Resistance", 'Boots'));
  assert.equal(pass.status, 'pass');
  assert.ok(pass.sources.some(s => s.source === 'veiled'));
  const wrong = rareLegality(...withAcq("Rarity: RARE\nG\nTitan Gauntlets\nItem Level: 84\nImplicits: 1\n{enchant}8% increased Movement Speed if you haven't been Hit Recently\n+70 to maximum Life", 'Gloves'));
  assert.equal(wrong.status, 'unavailable_in_league');
  assert.deepEqual(wrong.unavailable, ['labyrinth_enchant_wrong_item_class:EnchantmentMovementVelocityWhileHaventBeenHit2_']);
});
const withAcq = (text, slot) => [text, rareAcquisition(text, { slot })];

const SET_XML = (active, sets) => `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding><Build level="90" className="Witch" ascendClassName="None" mainSocketGroup="1"/>
<Items activeItemSet="${active}">
<Item id="1">Rarity: RARE\nClean Ring\nAmethyst Ring\nItem Level: 84\nImplicits: 1\n+15% to Chaos Resistance\n+70 to maximum Life</Item>
<Item id="2">Rarity: RARE\nOld Ring\nAmethyst Ring\nItem Level: 84\nImplicits: 1\n{range:1}+(17-23)% to Chaos Resistance\n+70 to maximum Life</Item>
<Item id="3">Rarity: RARE\nLoose Ring\nAmethyst Ring\nItem Level: 84\nImplicits: 1\n{range:1}+(17-23)% to Chaos Resistance\n+71 to maximum Life</Item>
${sets}
</Items></PathOfBuilding>`;

test('item set inventory: inactive sets and unreferenced items are judged apart from the active set', () => {
  const stub = text => ({ status: /\(17-23\)/.test(text) ? 'unavailable_in_league' : 'pass', reasons: /\(17-23\)/.test(text) ? ['legacy_base_implicit_range:ChaosResistImplicitRing1'] : [] });
  const xml = SET_XML(1, '<ItemSet id="1"><Slot name="Ring 1" itemId="1"/></ItemSet><ItemSet id="2" title="Old"><Slot name="Ring 1" itemId="2"/><Slot name="Ring 2" itemId="1"/></ItemSet>');
  const inv = itemSetInventory(xml, { legalityOf: stub });
  assert.equal(inv.sets, 2); assert.equal(inv.active, '1');
  assert.deepEqual(inv.inactive.map(r => [r.set, r.slot, r.item_id, r.status]), [['2', 'Ring 1', '2', 'unavailable_in_league']], 'an active-set item in another set is not counted again');
  assert.deepEqual(inv.unreferenced.map(r => [r.item_id, r.status]), [['3', 'unavailable_in_league']]);
  const s = summarizeInactiveSets([{ task: 'a', inventory: inv }, { task: 'b', inventory: null }]);
  assert.deepEqual([s.inactive_item_sets, s.tasks_with_inactive_rares, s.inactive_rare_items, s.inactive_rare.unavailable_in_league, s.unreferenced_rare_items], [1, 1, 1, 1, 1]);
  assert.equal(s.inactive_causes.legacy_base_implicit_range.items, 1);
  // Switching the active set swaps which items are judged as active.
  const swapped = itemSetInventory(SET_XML(2, '<ItemSet id="1"><Slot name="Ring 1" itemId="1"/></ItemSet><ItemSet id="2"><Slot name="Ring 1" itemId="2"/></ItemSet>'), { legalityOf: stub });
  assert.deepEqual(swapped.inactive.map(r => [r.set, r.item_id, r.status]), [['1', '1', 'pass']]);
});

test('the active verdict ignores inactive item sets', { skip: !cacheReady }, () => {
  const xml = SET_XML(1, '<ItemSet id="1"><Slot name="Ring 1" itemId="1"/></ItemSet><ItemSet id="2"><Slot name="Ring 1" itemId="2"/></ItemSet>');
  const f = inspectFeasibility(xml);
  assert.deepEqual(f.items.filter(i => i.acquisition).map(i => [i.slot, i.legality_status]), [['Ring 1', 'pass']]);
  assert.equal(itemSetInventory(xml).inactive[0].status, 'unavailable_in_league');
});

test('wave 3: PoB header affix counted in "Implicits:" is read as that explicit, not a unique implicit', { skip: !cacheReady }, () => {
  const text = 'Rarity: RARE\nG\nLeviathan Gauntlets\nSearing Exarch Item\nEater of Worlds Item\nCrafted: true\nPrefix: {range:1}IncreasedLife8\nPrefix: None\nSuffix: {range:1}ColdResist8\n'
    + 'Implicits: 3\n{eater}0.2% of Physical Damage Leeched as Life\n+129 to maximum Life\n{exarch}{range:0.5}Herald of Purity has (15-17)% increased Buff Effect\n+48% to Cold Resistance';
  const l = rareLegality(text, rareAcquisition(text, { slot: 'Gloves' }));
  assert.equal(l.status, 'pass', JSON.stringify(l.reasons));
  // Without the header the same line stays an unexplained implicit.
  const bare = text.replace(/Prefix: \{range:1\}IncreasedLife8\n/, '');
  assert.notEqual(rareLegality(bare, rareAcquisition(bare, { slot: 'Gloves' })).status, 'pass');
});

test('wave 3: catalyst quality without a name is inferred only when one catalyst explains every line', { skip: !cacheReady }, () => {
  const text = 'Rarity: RARE\nB\nCrystal Belt\nCatalystQuality: 20\nItem Level: 88\nImplicits: 1\n+94 to maximum Energy Shield\n+54 to maximum Energy Shield\n+46% to Fire Resistance';
  const l = rareLegality(text, rareAcquisition(text, { slot: 'Belt' }));
  assert.equal(l.status, 'pass', JSON.stringify(l.reasons));
  const plain = text.replace('CatalystQuality: 20\n', '');
  assert.equal(rareLegality(plain, rareAcquisition(plain, { slot: 'Belt' })).status, 'unknown', 'no catalyst quality: +54 stays outside the belt pool');
});

test('wave 3: a value no tier of the only group rolls is a legacy explicit range (unavailable)', { skip: !cacheReady }, () => {
  const text = 'Rarity: RARE\nJ\nHypnotic Eye Jewel\nItem Level: 69\nImplicits: 0\n10 to 13 Added Spell Chaos Damage while holding a Shield\n4% increased Cast Speed';
  const l = rareLegality(text, rareAcquisition(text, { slot: 'Belt Abyssal Socket 1' }));
  assert.equal(l.status, 'unavailable_in_league');
  assert.ok(l.unavailable.some(r => r.startsWith('legacy_explicit_range:')));
  const ok = text.replace('10 to 13', '6 to 12');
  assert.equal(rareLegality(ok, rareAcquisition(ok, { slot: 'Belt Abyssal Socket 1' })).status, 'pass');
  // A template many groups render (Global Accuracy) is never closed-world: stays unknown.
  const acc = 'Rarity: RARE\nH\nHubris Circlet\nItem Level: 77\nImplicits: 0\n13% increased Global Accuracy Rating\n10% increased Light Radius';
  assert.equal(rareLegality(acc, rareAcquisition(acc, { slot: 'Helmet' })).status, 'unknown');
});

test('wave 3: a replaced base implicit on an uncorrupted non-Eldritch rare is unavailable; Corrupted keeps it unknown', { skip: !cacheReady }, () => {
  const text = "Rarity: RARE\nG\nApothecary's Gloves\nItem Level: 80\nImplicits: 1\n16% increased Damage over Time\n+39% to Cold Resistance";
  const l = rareLegality(text, rareAcquisition(text, { slot: 'Gloves' }));
  assert.equal(l.status, 'unavailable_in_league');
  assert.deepEqual(l.unavailable, ['base_implicit_replaced:DegenerationDamageImplicit1']);
  const current = text.replace('16% increased Damage over Time', '+16% to Damage over Time Multiplier');
  assert.equal(rareLegality(current, rareAcquisition(current, { slot: 'Gloves' })).status, 'pass');
  const corrupted = text + '\nCorrupted';
  assert.notEqual(rareLegality(corrupted, rareAcquisition(corrupted, { slot: 'Gloves' })).status, 'unavailable_in_league');
});
