// Wave 4, package O (SYSTEM-ROADMAP P2): the generator delivers available and priceable items.
import test from 'node:test';
import assert from 'node:assert/strict';
import { legalizeItemText, dropUnavailableExplicits, slotCandidates, proposeRareReplacements, priceTieBreak, confirmedPositions, proposalConfirmed, generatorItemLegality, legalizeInactiveItemSets } from '../scripts/rare-replacement.mjs';
import { triageSeed, repairMoves } from '../scripts/design-seed-repair.mjs';
import { priceTieBreakReport } from '../scripts/design-generate.mjs';
import { decodeBuild } from '../scripts/pob.mjs';

// The abyss jewel of the elem-fireball source-2 seed (acceptance 3b): one explicit line of an older patch range.
const LEGACY_JEWEL = ['Rarity: RARE', 'Grim Orb', 'Hypnotic Eye Jewel', 'Item Level: 69', 'LevelReq: 52', 'Implicits: 0', 'Adds 10 to 13 Cold Damage to Spells', '4% increased Cast Speed',
  '10 to 13 Added Spell Chaos Damage while holding a Shield', '3 to 30 Added Spell Lightning Damage while holding a Shield'].join('\n');
const SLOT = 'Belt Abyssal Socket 1';

test('legacy explicit range: rewritten to a 3.30 tier of the same group, never above the author values', () => {
  const l = legalizeItemText(LEGACY_JEWEL, { slot: SLOT });
  assert.equal(l.before.status, 'unavailable_in_league');
  assert.ok(l.before.unavailable.includes('legacy_explicit_range:WeaponClassChaosDamage'));
  assert.equal(l.status, 'legalized');
  assert.equal(l.edits[0].op, 'explicit_to_3_30_tier');
  assert.equal(l.edits[0].to, '7 to 13 Added Spell Chaos Damage while holding a Shield');
  assert.notEqual(l.after.status, 'unavailable_in_league');
  assert.notEqual(l.after.status, 'fail');
  // Other lines untouched.
  assert.deepEqual(l.text.split('\n').filter(x => !/Chaos/.test(x)), LEGACY_JEWEL.split('\n').filter(x => !/Chaos/.test(x)));
});

test('explicit line drop: fallback without the unavailable line; pool of an abyss slot is no longer empty', () => {
  const d = dropUnavailableExplicits(LEGACY_JEWEL, ['legacy_explicit_range:WeaponClassChaosDamage']);
  assert.deepEqual(d.dropped, ['10 to 13 Added Spell Chaos Damage while holding a Shield']);
  assert.equal(dropUnavailableExplicits(LEGACY_JEWEL, ['legacy_base_implicit_range:X']), null);
  // Legalization that fails -> drop candidate; one that succeeds -> the legalized author item.
  const stubLegal = { status: 'not_legalizable', unresolved: ['legacy_explicit_range:WeaponClassChaosDamage'] };
  const uniquesOf = () => { throw new Error('Unknown slot ' + SLOT); };
  const s = slotCandidates({ file: null, slot: SLOT, text: LEGACY_JEWEL, legal: stubLegal, uniquesOf });
  assert.deepEqual(s.candidates.map(c => c.source), ['explicit_line_drop']);
  assert.equal(s.candidates[0].price.price_class, 'unknown');
  const s2 = slotCandidates({ file: null, slot: SLOT, text: LEGACY_JEWEL, legal: legalizeItemText(LEGACY_JEWEL, { slot: SLOT }), uniquesOf });
  assert.equal(s2.candidates[0].source, 'author_item_legalized');
  // The repair move table now gets a move for this slot.
  const moves = repairMoves({ code: 'item_unavailable_in_league', failure: { slot: SLOT }, build: { groups: [], slots: new Map() }, gems: new Map(), itemCandidates: () => s2.candidates });
  assert.ok(moves.length >= 1); assert.equal(moves[0].detail.source, 'author_item_legalized'); assert.equal(moves[0].changes.replace_items[0].slot, SLOT);
});

test('inactive item sets: an explicit tier rewrite is applied in place', () => {
  const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const xml = `<PathOfBuilding><Build level="90"/><Items activeItemSet="1"><Item id="1">\n${esc(LEGACY_JEWEL)}\n</Item><ItemSet id="1"/><ItemSet id="2"><Slot name="${SLOT}" itemId="1"/></ItemSet></Items><Tree/></PathOfBuilding>`;
  const r = legalizeInactiveItemSets(xml, { decode: decodeBuild });
  assert.equal(r.rows[0].status, 'legalized_in_place');
  assert.match(r.xml, /7 to 13 Added Spell Chaos Damage while holding a Shield/);
});

test('legality fail of a known slot makes item_structural_failure repairable; other structural failures block', () => {
  const state = { validation: { feasibility: { items: [{ slot: 'Gloves', status: 'fail', legality_status: 'fail', legality: { reasons: ['affix_group_conflict'] } }, { slot: 'Helmet', status: 'pass', legality_status: 'pass' }] } } };
  const legality = generatorItemLegality(state);
  assert.deepEqual(legality.failed.map(x => x.slot), ['Gloves']);
  assert.deepEqual(legality.structural, [{ slot: 'Gloves', legality_status: 'fail' }]);
  const seed = { id: 'x--seed', status: 'rejected', seed: { file: 's' }, metrics: { boss_dps: 1e6 }, item_legality: legality,
    failures: [{ code: 'export_not_verified', detail: JSON.stringify({ differences: [], failures: ['item_structural_failure'] }) }] };
  const t = triageSeed(seed, { best: null });
  assert.equal(t.eligible, true); assert.deepEqual(t.targets, ['item_legality_fail']);
  assert.deepEqual(t.synthetic_failures.map(f => f.slot), ['Gloves']);
  // A structural failure that is not a legality fail (sockets, unknown slot) still blocks.
  const other = { ...seed, item_legality: { ...legality, structural: [{ slot: 'Gloves', legality_status: 'pass' }] } };
  for (const s of [other, { ...seed, item_legality: undefined }]) { const x = triageSeed(s, { best: null }); assert.equal(x.eligible, false); assert.ok(x.blockers.includes('export_not_verified:item_structural_failure')); }
});

test('priceTieBreak: within the threshold more confirmed positions win; outside it the strongest stays; cost reported', () => {
  const rows = [{ id: 'a', v: 100, e: 1000, c: 10 }, { id: 'b', v: 95, e: 990, c: 14 }, { id: 'c', v: 80, e: 2000, c: 30 }];
  const opts = { valueOf: r => r.v, ehpOf: r => r.e, confirmedOf: r => r.c };
  const t = priceTieBreak(rows, opts);
  assert.equal(t.order[0].id, 'b'); assert.equal(t.record.applied, true);
  assert.equal(t.record.strength_cost.boss_dps_pct, -5); assert.equal(t.record.strength_cost.ehp_pct, -1);
  // EHP loss above the threshold excludes an option even when damage is close.
  assert.equal(priceTieBreak([rows[0], { id: 'd', v: 99, e: 850, c: 50 }], opts).order[0].id, 'a');
  // Equal counts keep the strongest; unknown confirmation never beats a known count.
  assert.equal(priceTieBreak([rows[0], { ...rows[1], c: 10 }], opts).record.applied, false);
  assert.equal(priceTieBreak([{ ...rows[0], c: 0 }, { ...rows[1], c: null }], opts).order[0].id, 'a');
  // Threshold is a parameter.
  assert.equal(priceTieBreak(rows, { ...opts, threshold: 0.25 }).order[0].id, 'c');
  assert.equal(priceTieBreak([], opts).record.reason, 'no_options');
});

test('confirmed positions and proposal classes follow the ledger classes; unknown is not confirmed', () => {
  const ledger = { components: [{ cost_class: 'rule_confirmed' }, { cost_class: 'market_snapshot_confirmed' }, { cost_class: 'craft_upper_bound_confirmed' }, { cost_class: 'estimated' }, { cost_class: 'unknown' }] };
  assert.deepEqual(confirmedPositions(ledger), { confirmed: 3, total: 5, unknown: 1 });
  assert.equal(confirmedPositions(null), null);
  assert.equal(proposalConfirmed({ price_class: 'market_reference' }), true);
  assert.equal(proposalConfirmed({ price_class: 'craft_estimated', complete: false }), false);
  assert.equal(proposalConfirmed({ price_class: 'craft_estimated', complete: true }), true);
  assert.equal(proposalConfirmed({ price_class: 'unknown' }), false);
});

test('generator report: tie-break over passing prototypes, rejected never chosen, front head moved, off by request', () => {
  const kit = n => ({ complete_kit: { components: Array.from({ length: 10 }, (_, k) => ({ cost_class: k < n ? 'market_snapshot_confirmed' : 'unknown' })) } });
  const results = [{ id: 'a', status: 'passed', metrics: { boss_dps: 100, ehp: 1000, balanced: 316 }, budget: kit(2) }, { id: 'b', status: 'passed', metrics: { boss_dps: 93, ehp: 1000, balanced: 305 }, budget: kit(6) },
    { id: 'r', status: 'rejected', metrics: { boss_dps: 99, ehp: 1000, balanced: 315 }, budget: kit(10) }];
  const front = { front: [{ id: 'a' }, { id: 'b' }] };
  const rec = priceTieBreakReport(results, front, {});
  assert.equal(rec.chosen.id, 'b'); assert.equal(rec.front_head, 'b'); assert.deepEqual(front.front.map(x => x.id), ['b', 'a']);
  assert.ok(rec.strength_cost.balanced_pct < 0 && rec.strength_cost.balanced_pct > -4); // default priority is balanced
  assert.equal(priceTieBreakReport(results, { front: [{ id: 'a' }, { id: 'b' }] }, { preferences: { priority: 'boss_dps' } }).strength_cost.boss_dps_pct, -7);
  assert.equal(priceTieBreakReport(results, { front: [{ id: 'a' }] }, { price_tie_break: { enabled: false } }).reason, 'disabled');
  assert.equal(priceTieBreakReport(results, { front: [] }, { preferences: { priority: 'cost' } }).reason, 'cost_priority');
});

test('unknown-legality slot: replaced only by a legal proposal within the strength threshold; gates unchanged', () => {
  const unknownRing = ['Rarity: RARE', 'Odd Loop', 'Gold Ring', 'Item Level: 84', 'Implicits: 1', '+(6-15)% to all Elemental Resistances', '+60 to maximum Life', 'This line is not a 3.30 mod at all'].join('\n');
  const uniqueText = 'Rarity: UNIQUE\nTest Band\nGold Ring\nImplicits: 0\n+50 to maximum Life';
  const uniquesOf = ({ slot }) => ({ candidates: [{ id: 'u1', changes: { replace_items: [{ slot, text: uniqueText }] }, generated: { name: 'Test Band' } }] });
  const legalityOf = text => (/not a 3\.30 mod/.test(text) ? { status: 'unknown', reasons: ['unmatched_explicit:text_not_in_3_30'] } : { status: 'pass', reasons: [] });
  const marketPriceOf = () => ({ price_class: 'market_reference', chaos: 5, quote: false });
  const baseline = { main_skill: { id: 'S' }, applied_supports: [], output: { CombinedDPS: 100, TotalEHP: 1000, Life: 1000 } };
  const run = dps => ({ run: { calculation_id: 'c', main_skill: { id: 'S' }, applied_supports: [], output: { CombinedDPS: dps, TotalEHP: 1000, Life: 1000 } }, state: { validation: { valid: true, failures: [] }, checks: {} } });
  const build = { slots: new Map([['Ring 1', unknownRing]]) };
  const go = (dps, extra = {}) => proposeRareReplacements({ file: null, build, request: {}, baseline, evaluate: () => run(dps), maxCalcs: 4, uniquesOf, legalityOf, marketPriceOf, unknownTargets: true, unknownCalcs: 2, ...extra });
  const near = go(95);
  const slot = near.slots.find(s => s.slot === 'Ring 1');
  assert.equal(slot.target, 'unknown_legality'); assert.equal(slot.selected, 'u1');
  assert.equal(slot.strength_cost.damage_pct, -5); assert.equal(slot.strength_cost.price_confirmed, true);
  assert.deepEqual(near.applied.map(a => a.slot), ['Ring 1']); assert.equal(near.counts.unknown_replaced, 1);
  const far = go(50);
  assert.equal(far.slots[0].selected, null); assert.ok(far.slots[0].candidates.find(c => c.id === 'u1').over_threshold);
  assert.equal(far.applied.length, 0);
  // Off by default: unknown slots are not targets.
  assert.equal(proposeRareReplacements({ file: null, build, request: {}, baseline, evaluate: () => run(95), maxCalcs: 4, uniquesOf, legalityOf, marketPriceOf }).slots.length, 0);
});
