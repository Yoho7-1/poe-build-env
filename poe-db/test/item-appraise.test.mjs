import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseItemText, pseudoTotals, appraiseItem, appraiseCommand, appraiseHelp, resolvePobRanges, textTemplates, magnitudeEffects, scaleFactor, modScalability } from '../scripts/item-appraise.mjs';
import { buildItem } from '../scripts/item-builder.mjs';
import { agent } from '../scripts/agent.mjs';

const cacheReady = fs.existsSync(fileURLToPath(new URL('../cache/knowledge/mods.json', import.meta.url)));
const engineReady = process.platform === 'win32' && fs.existsSync(fileURLToPath(new URL('../vendor/pob/src/Classes/Item.lua', import.meta.url)));
const fixture = fileURLToPath(new URL('../fixtures/fireball-control.xml', import.meta.url));

const GAME_RING = `Item Class: Rings
Rarity: Rare
Doom Loop
Two-Stone Ring
--------
Requirements:
Level: 64
--------
Item Level: 84
--------
+14% to Cold and Lightning Resistances (implicit)
--------
+68 to maximum Life
+42% to Fire Resistance
+40 to Strength
+25% to Lightning Resistance (crafted)
--------
Shaper Item
Corrupted`;

const ADVANCED_HELMET = `Item Class: Helmets
Rarity: Rare
Grim Crown
Hubris Circlet
--------
Quality: +20% (augmented)
Energy Shield: 250 (augmented)
--------
Sockets: B-B-B-B
--------
Item Level: 86
--------
{ Prefix Modifier "Fecund" (Tier: 1) — Life }
+95(90-99) to maximum Life
{ Suffix Modifier "of the Ice" (Tier: 3) — Elemental, Cold, Resistance }
+33(30-35)% to Cold Resistance
{ Master Crafted Suffix Modifier "of Craft" (Rank: 2) — Elemental, Fire, Resistance }
+23(21-28)% to Fire Resistance (crafted)`;

test('parser reads game text: header, sections, markers, influences and flags', () => {
  const item = parseItemText(GAME_RING);
  assert.equal(item.format, 'game');
  assert.deepEqual([item.rarity, item.name, item.base_line, item.item_level], ['rare', 'Doom Loop', 'Two-Stone Ring', 84]);
  assert.deepEqual(item.implicits.map(row => row.text), ['+14% to Cold and Lightning Resistances']);
  assert.deepEqual(item.mods.map(row => [row.text, row.marker]), [['+68 to maximum Life', null], ['+42% to Fire Resistance', null], ['+40 to Strength', null], ['+25% to Lightning Resistance', 'crafted']]);
  assert.deepEqual(item.influences, ['Shaper']);
  assert.deepEqual(item.flags, ['Corrupted']);
  assert.ok(item.skipped.includes('Level: 64'), 'requirement lines are not mods');
});

test('parser reads advanced copy headers, strips value ranges and keeps {crafted} PoB markers', () => {
  const item = parseItemText(ADVANCED_HELMET);
  assert.equal(item.advanced, true);
  assert.equal(item.quality, 20);
  assert.equal(item.sockets, 'B-B-B-B');
  assert.deepEqual(item.mods.map(row => row.text), ['+95 to maximum Life', '+33% to Cold Resistance', '+23% to Fire Resistance']);
  assert.deepEqual(item.mods.map(row => [row.header.side, row.header.tier]), [['prefix', 1], ['suffix', 3], ['suffix', null]]);
  assert.equal(item.mods[2].marker, 'crafted');
  const pob = parseItemText('Rarity: RARE\nX\nHubris Circlet\nItem Level: 86\nImplicits: 0\n+90 to maximum Life\n{crafted}+30% to Fire Resistance');
  assert.equal(pob.format, 'pob');
  assert.deepEqual(pob.mods.map(row => [row.text, row.marker]), [['+90 to maximum Life', null], ['+30% to Fire Resistance', 'crafted']]);
  assert.throws(() => parseItemText('no item here'), /Rarity/);
});

test('pseudo totals follow trade conventions (dual/all resistances, strength to life)', () => {
  const pseudo = pseudoTotals(['+14% to Cold and Lightning Resistances', '+10% to all Elemental Resistances', '+60 to maximum Life', '+40 to Strength',
    '+20 to all Attributes', '+13% to Chaos Resistance', '+10% to maximum Fire Resistance', '25% increased Movement Speed']);
  assert.equal(pseudo.cold_res, 24);
  assert.equal(pseudo.fire_res, 10, 'maximum resistance lines are not resistances');
  assert.equal(pseudo.total_elemental_resistance, 10 + 24 + 24);
  assert.equal(pseudo.total_resistance, 58 + 13);
  assert.equal(pseudo.strength, 60);
  assert.equal(pseudo.total_life_with_strength, 90);
  assert.equal(pseudo.movement_speed, 25);
});

test('appraisal recovers mod ids, tiers and roll quality of a built item (round trip)', { skip: !cacheReady }, () => {
  const built = buildItem({ base: 'Hubris Circlet', item_level: 86, name: 'Round Trip', roll: 'max', mods: ['maximum Life:T1', 'Cold Resistance:T2', 'Intelligence:T3'], crafted: ['Fire Resistance'] });
  assert.equal(built.legal, true, JSON.stringify(built.violations));
  const result = appraiseItem(built.text);
  const natural = result.mods.filter(row => row.kind === 'natural');
  assert.deepEqual(natural.map(row => row.id).sort(), built.item.mods.filter(row => row.kind === 'natural').map(row => row.id).sort());
  assert.deepEqual(natural.map(row => row.tier).sort(), [1, 2, 3]);
  assert.ok(natural.every(row => row.roll_quality === 1), 'max rolls have quality 1');
  assert.equal(result.mods.find(row => row.kind === 'crafted').id, built.item.mods.find(row => row.kind === 'crafted').id);
  assert.deepEqual(result.summary.affixes.open, { prefix: 2, suffix: 0 });
  assert.equal(result.unmatched_mods.length, 0);
  assert.equal(result.market.offline_price_available, false);
  assert.ok(result.market.trade_search.filters.some(row => row.filter.includes('total maximum Life')));
});

test('ambiguous bases, advanced grouping, corruption and merged lines are reported', { skip: !cacheReady }, () => {
  const ring = appraiseItem(GAME_RING);
  assert.equal(ring.item.base_id, 'Metadata/Items/Rings/Ring13', 'Two-Stone Ring variant chosen by its implicit');
  assert.equal(ring.summary.modifiable, false);
  assert.equal(ring.summary.bench_craft_possible, false);
  assert.ok(ring.pob_text.includes('Shaper Item') && ring.pob_text.endsWith('Corrupted'));
  const helmet = appraiseItem(ADVANCED_HELMET);
  assert.equal(helmet.advanced_copy, true);
  assert.deepEqual(helmet.mods.map(row => row.side), ['prefix', 'suffix', 'suffix']);
  assert.equal(helmet.mods[0].game_tier, 1);
  // 137 + 31 life summed into one line by the game (normal copy): no single mod has that range.
  const merged = appraiseItem('Rarity: Rare\nX\nHubris Circlet\n--------\nItem Level: 86\n--------\n+400 to maximum Life');
  assert.equal(merged.unmatched_mods[0].possibly_merged, true);
  assert.ok(merged.warnings.some(row => row.code === 'merged_lines_possible'));
  const unique = appraiseItem('Rarity: Unique\nGoldrim\nLeather Cap\n--------\nItem Level: 80');
  assert.match(unique.note, /price get Goldrim/);
  assert.throws(() => appraiseItem('Rarity: Rare\nUnidentified\nHubris Circlet\n--------\nUnidentified'), /Unidentified/);
});

test('CLI is registered under item appraise', { skip: !cacheReady }, () => {
  assert.ok(Object.keys(appraiseHelp)[0].startsWith('item appraise'));
  assert.ok(Object.keys(agent(['help', '--full']).commands).some(key => key.startsWith('item appraise')));
  const result = agent(['item', 'appraise', '--text', GAME_RING, '--brief']);
  assert.equal(result.item.base, 'Two-Stone Ring');
  assert.equal(result.pob_text, undefined);
  assert.throws(() => appraiseCommand([]), /--file/);
});

test('--check measures build value in PoB', { skip: !cacheReady || !engineReady }, () => {
  const built = buildItem({ base: 'Hubris Circlet', item_level: 86, name: 'Check Me', mods: ['maximum Life:T1'] });
  const result = appraiseCommand(['--text', built.text, '--check', fixture]);
  assert.equal(result.build_value.slot, 'Helmet');
  assert.equal(result.build_value.ok, true);
  assert.ok(result.build_value.key_stats.Life.delta > 0);
});

test('PoB range syntax resolves to the rolled value inside its own range (pinned applyRange)', () => {
  assert.equal(resolvePobRanges('+(23-37)% to Chaos Resistance', 0.5), '+30% to Chaos Resistance');
  assert.equal(resolvePobRanges('(9-10)% increased Mana Reservation Efficiency of Skills', 1), '10% increased Mana Reservation Efficiency of Skills');
  assert.equal(resolvePobRanges('Non-Channelling Skills have -(7-6) to Total Mana Cost', 0.5), 'Non-Channelling Skills have -7 to Total Mana Cost');
  assert.equal(resolvePobRanges('Adds (10-15) to (20-25) Cold Damage', 0), 'Adds 10 to 20 Cold Damage');
  assert.equal(resolvePobRanges('(0.4-0.6)% of Damage Leeched', 0.5), '0.5% of Damage Leeched');
  const item = parseItemText('Rarity: RARE\nX\nAmethyst Ring\nImplicits: 0\n{range:0.5}+(23-37)% to Chaos Resistance');
  assert.equal(item.mods[0].text, '+30% to Chaos Resistance');
  // Game advanced text keeps the shown value and drops the range annotation.
  const game = parseItemText('Item Class: Rings\nRarity: Rare\nX\nAmethyst Ring\n--------\n+30(23-37)% to Chaos Resistance');
  assert.equal(game.mods[0].text, '+30% to Chaos Resistance');
});

// Implicits are solved in stages by source (base -> Eldritch only on flagged items -> corruption -> whole domain).
const ring = (implicits, extra = '') => `Rarity: RARE\nStaged\nAmethyst Ring\nItem Level: 84\n${extra}Implicits: ${implicits.length}\n${implicits.join('\n')}\n+70 to maximum Life`;
const legalityRows = a => a.legality.implicits.map(r => [r.id, r.source, r.availability]);

test('staged implicits: the base explains its line, a corrupted second line stays a corruption implicit', { skip: !cacheReady }, () => {
  const a = appraiseItem(ring(['+17% to Chaos Resistance', '+25% to Chaos Resistance']) + '\nCorrupted');
  assert.deepEqual(legalityRows(a), [['ChaosResistImplicitRing1', 'base', 'available'], ['V2ChaosResistanceCorrupted', 'corruption', 'available']]);
  assert.deepEqual(a.unmatched_implicits, []);
  // Without "Corrupted" the corruption implicit is not a 3.30 source on this item.
  const plain = appraiseItem(ring(['+17% to Chaos Resistance', '+25% to Chaos Resistance']));
  assert.equal(plain.legality.implicits[1].availability, 'unknown');
  assert.match(plain.legality.implicits[1].reason, /^corrupted_implicit_without_corrupted_flag:/);
});

test('staged implicits: a stale base implicit range on an uncorrupted ring is legacy, not a corruption or unique implicit', { skip: !cacheReady }, () => {
  const a = appraiseItem(ring(['{range:1}+(17-23)% to Chaos Resistance']));
  assert.deepEqual(legalityRows(a), [['V2ChaosResistanceCorrupted', 'legacy_base_implicit_range', 'unavailable_in_league']]);
  assert.equal(a.legality.implicits[0].reason, 'legacy_base_implicit_range:ChaosResistImplicitRing1');
});

const helmet = (flags, implicits) => `Rarity: RARE\nStaged\nHubris Circlet\nItem Level: 84\n${flags}Implicits: ${implicits.length}\n${implicits.join('\n')}\n+70 to maximum Life`;
test('staged implicits: Eldritch pools only for flagged items; zero-weight Eldritch mods are legacy', { skip: !cacheReady }, () => {
  const flagged = appraiseItem(helmet('Searing Exarch Item\nEater of Worlds Item\n', ['{exarch}10% increased Cast Speed', '{eater}8% of Physical Damage from Hits taken as Lightning Damage']));
  assert.deepEqual(flagged.legality.implicits.map(r => [r.source, r.availability]), [['eldritch', 'available'], ['eldritch', 'available']]);
  assert.ok(flagged.implicits.every(r => /EldritchImplicit/.test(r.id) && !/Presence/.test(r.id)));
  const unflagged = appraiseItem(helmet('', ['10% increased Cast Speed']));
  assert.ok(unflagged.legality.implicits.every(r => r.availability !== 'available'), 'an unflagged item never gets an Eldritch source');
  const legacy = appraiseItem(helmet('Searing Exarch Item\n', ['{exarch}26% reduced Mana Cost of Attacks']));
  assert.deepEqual(legacy.legality.implicits.map(r => [r.source, r.availability]), [['eldritch', 'unavailable_in_league']]);
  assert.match(legacy.legality.implicits[0].reason, /^eldritch_implicit_not_spawnable:/);
});

test('mods whose stat the Craft Lab translation cannot render match through the RePoE text', { skip: !cacheReady }, () => {
  const a = appraiseItem('Rarity: RARE\nT\nDespot Axe\nItem Level: 84\nImplicits: 0\n128% increased Physical Damage\nAdds 35 to 68 Physical Damage\n25% increased Attack Speed');
  assert.deepEqual(a.mods.map(m => m.id).sort(), ['LocalAddedPhysicalDamageTwoHand8', 'LocalIncreasedAttackSpeed7', 'LocalIncreasedPhysicalDamagePercent5']);
  assert.deepEqual(a.unmatched_mods, []);
  assert.deepEqual(textTemplates({ text: '-(21-18)% to [PlayerItemRarity|Item Rarity]', stats: [] }), [{ templates: ['#% to item rarity'], lo: [-21], hi: [-18] }]);
  assert.equal(textTemplates({ text: '5% increased Action Speed', stats: [{ id: 'local_influence_mod_requires_unique_monster_presence' }] }), null, 'Presence text omits its condition');
});

test('PoB "Implicits: N" counts enchant lines; {enchant}{crafted} is an enchant, the next line an explicit', () => {
  const item = parseItemText('Rarity: RARE\nX\nTaurus Talisman\nImplicits: 1\n{tags:endurance_charge}{enchant}{crafted}+1 to Maximum Endurance Charges\n{suffix}+42 to Intelligence');
  assert.deepEqual(item.enchants.map(r => r.text), ['+1 to Maximum Endurance Charges']);
  assert.deepEqual(item.implicits, []);
  assert.deepEqual(item.mods.map(r => r.text), ['+42 to Intelligence']);
});

test('unmatched lines are classed: pre-3.30 stat text vs merged/out of range; Hollow Fossil abyssal socket matches', { skip: !cacheReady }, () => {
  const a = appraiseItem('Rarity: RARE\nT\nHubris Circlet\nItem Level: 84\nImplicits: 0\n+70 to maximum Life\n20% increased Rarity of Items found\nHas 1 Abyssal Socket\n+300 to maximum Energy Shield');
  assert.deepEqual(a.legality.unmatched_mods.map(r => [r.text, r.class]), [['20% increased Rarity of Items found', 'text_not_in_3_30'], ['+300 to maximum Energy Shield', 'merged_or_out_of_range']]);
  assert.ok(a.mods.some(m => m.id === 'DelveAbyssJewelSocket1'));
});

test('a line that is the sum of two natural-pool mods of different groups is a legal (merged) grouping', { skip: !cacheReady }, () => {
  const a = appraiseItem('Rarity: RARE\nT\nAmethyst Ring\nItem Level: 84\nImplicits: 1\n+15% to Chaos Resistance\n+50% to Item Rarity');
  assert.deepEqual(a.unmatched_mods, []);
  const merged = a.mods.filter(m => m.merged_line);
  assert.equal(merged.length, 2);
  assert.deepEqual(merged.map(m => m.side).sort(), ['prefix', 'suffix']);
  assert.ok(a.warnings.some(w => w.code === 'merged_lines_resolved') && !a.warnings.some(w => w.code === 'merged_lines_possible'));
});

// ---------- wave 1: value scaling, hybrid merged lines, veiled mods, enchants outside {enchant}
test('magnitude lines parse like pinned Item.lua; the factor follows mod tags and type', () => {
  const e = magnitudeEffects(['8% increased Explicit Defence Modifier magnitudes', '100% increased Explicit Modifier magnitudes', '20% increased effect of Suffixes',
    'Explicit Modifier magnitudes are doubled', '12% increased Explicit Physical and Chaos Damage Modifier magnitudes', '+70 to maximum Life']);
  assert.deepEqual(e.map(x => [x.modType, x.tags, x.quality, x.multiplier]), [['explicit', ['defences'], 8, null], ['explicit', [], 100, null], [null, ['suffix'], 20, null],
    ['explicit', [], 100, 2], ['explicit', ['damage'], 12, null]]);
  const es = { implicit_tags: ['defences', 'energy_shield'], generation_type: 'prefix', domain: 'item' }, life = { implicit_tags: ['resource', 'life'], generation_type: 'prefix', domain: 'item' };
  assert.equal(scaleFactor(es, 'explicit', { effects: [e[0]] }), 1.08);
  assert.equal(scaleFactor(life, 'explicit', { effects: [e[0]] }), 1);
  assert.equal(scaleFactor(life, 'implicit', { effects: [e[1]] }), 1, 'explicit magnitudes leave implicits alone');
  assert.equal(scaleFactor(life, 'explicit', { catalyst: 'Fertile', catalystQuality: 20, effects: [e[1]] }), 2.2, 'catalyst first, magnitudes added');
});

test('scalability comes from PoB ModScalability, written-back fixed values included', { skip: !engineReady }, () => {
  const t = modScalability();
  assert.deepEqual(t.get('# to dexterity'), [true]);
  assert.deepEqual(t.get('#% increased damage per 15 dexterity'), [true]);
});

test('Simplex Amulet doubles explicit ranges and lowers the affix limits from its implicit', { skip: !cacheReady }, () => {
  const text = l => `Rarity: RARE\nS\n${l}\nItem Level: 84\nImplicits: 4\n-2 Prefix Modifiers allowed\n-1 Suffix Modifier allowed\nImplicit Modifiers Cannot Be Changed\n100% increased Explicit Modifier magnitudes\n+110 to Dexterity\n+180 to maximum Life`;
  const a = appraiseItem(text('Simplex Amulet'));
  assert.deepEqual(a.unmatched_mods, []);
  assert.deepEqual(a.mods.map(m => m.id).sort(), ['Dexterity9', 'IncreasedLife6']);
  assert.deepEqual([a.summary.affixes.capacity.prefix, a.summary.affixes.capacity.suffix], [1, 2]);
  assert.ok(a.warnings.some(w => w.code === 'scaled_values'));
  const plain = appraiseItem('Rarity: RARE\nS\nOnyx Amulet\nItem Level: 84\nImplicits: 1\n+12 to all Attributes\n+110 to Dexterity');
  assert.deepEqual(plain.unmatched_mods.map(u => u.text), ['+110 to Dexterity'], 'without the magnitude line the value stays out of range');
});

test('catalyst quality scales matching mods only when the item text names it', { skip: !cacheReady }, () => {
  const ring = cat => `Rarity: RARE\nC\nAmethyst Ring\nItem Level: 84\n${cat}Implicits: 1\n+16% to Chaos Resistance\n+42% to Chaos Resistance\n+70 to maximum Life`;
  assert.deepEqual(appraiseItem(ring('Catalyst: Prismatic\nCatalystQuality: 20\n')).unmatched_mods, []);
  assert.deepEqual(appraiseItem(ring('')).unmatched_mods.map(u => u.text), ['+42% to Chaos Resistance']);
  const game = parseItemText('Item Class: Rings\nRarity: Rare\nX\nAmethyst Ring\n--------\nQuality (Resistance Modifiers): +20% (augmented)\n--------\nItem Level: 84\n--------\n+16% to Chaos Resistance (implicit)\n--------\n+42% to Chaos Resistance');
  assert.deepEqual([game.catalyst, game.catalyst_quality], ['Prismatic', 20]);
});

test('a merged line shared by a hybrid and a single mod is solved with the hybrid second line (Heist physical magnitude)', { skip: !cacheReady }, () => {
  const a = appraiseItem('Rarity: RARE\nB\nSpine Bow\nItem Level: 89\nImplicits: 1\n{crafted}8% increased Explicit Physical Modifier magnitudes\n278% increased Physical Damage\nAdds 50 to 88 Physical Damage\n+207 to Accuracy Rating\n29% increased Critical Strike Chance');
  assert.deepEqual(a.unmatched_mods, []);
  const merged = a.mods.filter(m => m.merged_line).map(m => m.id).sort();
  assert.deepEqual(merged, ['LocalIncreasedPhysicalDamagePercent8', 'LocalIncreasedPhysicalDamagePercentAndAccuracyRating8']);
  assert.deepEqual(a.mods.find(m => m.id === 'LocalIncreasedPhysicalDamagePercentAndAccuracyRating8').lines, ['278% increased Physical Damage', '+207 to Accuracy Rating']);
  assert.equal(a.legality.enchants[0].source, 'heist_enchant', 'the magnitude line keeps its own (unverified) source');
  assert.ok(a.warnings.some(w => w.code === 'merged_lines_resolved'));
});

test('a veiled hybrid explains two lines that no natural mod fits; its source is veiled', { skip: !cacheReady }, () => {
  const a = appraiseItem("Rarity: RARE\nV\nLegion Boots\nItem Level: 84\nImplicits: 0\n+70 to maximum Life\n27% increased Movement Speed\n10% increased Movement Speed if you haven't been Hit Recently\n+40% to Cold Resistance");
  assert.deepEqual(a.unmatched_mods, []);
  assert.ok(a.mods.some(m => m.id === 'JunMasterVeiledMovementVelocityAndMovementVelocityIfNotHitRecently'));
});

test('labyrinth enchants: bound to the item class; an unmarked one in the explicit block is read as enchant', { skip: !cacheReady }, () => {
  const ms = "8% increased Movement Speed if you haven't been Hit Recently";
  const boots = appraiseItem(`Rarity: RARE\nU\nLegion Boots\nItem Level: 84\nImplicits: 0\n+70 to maximum Life\n25% increased Movement Speed\n${ms}\n+40% to Cold Resistance`);
  assert.deepEqual(boots.unmatched_mods, []);
  assert.deepEqual(boots.legality.enchants.map(e => [e.source, e.availability, !!e.unmarked]), [['labyrinth_enchant', 'available', true]]);
  assert.ok(boots.warnings.some(w => w.code === 'enchant_line_without_marker'));
  const marked = appraiseItem(`Rarity: RARE\nG\nLegion Boots\nItem Level: 84\nImplicits: 1\n{enchant}${ms}\n+70 to maximum Life`);
  assert.deepEqual(marked.legality.enchants.map(e => [e.source, e.availability]), [['labyrinth_enchant', 'available']]);
  const gloves = appraiseItem(`Rarity: RARE\nG\nTitan Gauntlets\nItem Level: 84\nImplicits: 1\n{enchant}${ms}\n+70 to maximum Life`);
  assert.deepEqual(gloves.legality.enchants.map(e => [e.availability, e.reason]), [['unavailable_in_league', 'labyrinth_enchant_wrong_item_class:EnchantmentMovementVelocityWhileHaventBeenHit2_']]);
});

test('a Talisman enchant is available on its own Talisman base only (3.29 revamp, PoB Bases enchantIds)', { skip: !cacheReady }, () => {
  const a = appraiseItem('Rarity: RARE\nX\nTaurus Talisman\nItem Level: 84\nImplicits: 1\n{enchant}{crafted}+1 to Maximum Endurance Charges\n+42 to Intelligence');
  assert.deepEqual(a.legality.enchants.map(e => [e.source, e.availability, e.reason]), [['talisman_enchant', 'available', null]]);
  const b = appraiseItem('Rarity: RARE\nX\nOnyx Amulet\nItem Level: 84\nImplicits: 2\n{enchant}{crafted}+1 to Maximum Endurance Charges\n+12 to all Attributes\n+42 to Intelligence');
  assert.equal(b.legality.enchants[0].availability, 'unavailable_in_league');
  assert.match(b.legality.enchants[0].reason, /^talisman_enchant_wrong_base:/);
});
