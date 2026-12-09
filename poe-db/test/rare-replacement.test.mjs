import test from 'node:test';
import assert from 'node:assert/strict';
import { rewriteToRange, lineTemplate, legalizeItemText, legalizeBuildItems, gateVerdict, proposeRareReplacements, withSockets, generatorItemLegality, deltaOf } from '../scripts/rare-replacement.mjs';
import { validateRequest, validateRareReplacement, REQUEST_SCHEMA } from '../scripts/design-blueprint.mjs';
import { missingMandatoryText } from '../scripts/design-workflow.mjs';

const LEGACY_RING = ['Rarity: RARE', 'Test Loop', 'Amethyst Ring', 'Item Level: 84', 'Implicits: 1', '{tags:chaos,resistance}{range:1}+(17-23)% to Chaos Resistance', '+60 to maximum Life', '+30% to Fire Resistance', '+30% to Cold Resistance'].join('\n');

test('rewriteToRange keeps the roll position, clamps fixed values and refuses token mismatches', () => {
  const stats = [{ min: 13, max: 19 }];
  assert.equal(rewriteToRange('{tags:chaos}{range:1}+(17-23)% to Chaos Resistance', stats), '{tags:chaos}{range:1}+(13-19)% to Chaos Resistance');
  assert.equal(rewriteToRange('+23% to Chaos Resistance', stats), '+19% to Chaos Resistance');
  assert.equal(rewriteToRange('+15% to Chaos Resistance', stats), '+15% to Chaos Resistance');
  assert.equal(rewriteToRange('Adds 1 to 2 Damage', stats), null);
  assert.equal(lineTemplate('{range:0.5}+(17-23)% to Chaos Resistance'), lineTemplate('+19% to Chaos Resistance'));
});

test('legacy Amethyst Ring implicit is legalized from pinned 3.30 data and leaves unavailable_in_league', () => {
  const l = legalizeItemText(LEGACY_RING, { slot: 'Ring 1' });
  assert.equal(l.before.status, 'unavailable_in_league');
  assert.equal(l.status, 'legalized');
  assert.match(l.text, /\{range:1\}\+\(13-19\)% to Chaos Resistance/);
  assert.equal(l.edits[0].op, 'implicit_to_3_30_range');
  assert.notEqual(l.after.status, 'unavailable_in_league');
  // An already legal item is unchanged; a unique is not a rare.
  assert.equal(legalizeItemText(l.text, { slot: 'Ring 1' }).status, 'unchanged');
  assert.equal(legalizeItemText('Rarity: UNIQUE\nX\nAmethyst Ring', {}).status, 'not_rare');
});

test('unresolvable unavailable reasons stay unavailable (never guessed legal)', () => {
  const legalityOf = () => ({ status: 'unavailable_in_league', reasons: ['base_not_released:unique_only:Ornate Quiver'], unavailable: ['base_not_released:unique_only:Ornate Quiver'] });
  const l = legalizeItemText('Rarity: RARE\nX\nOrnate Quiver\nImplicits: 0\n+10 to maximum Life', { legalityOf });
  assert.equal(l.status, 'not_legalizable');
  assert.deepEqual(l.unresolved, ['base_not_released:unique_only:Ornate Quiver']);
  const b = legalizeBuildItems({ slots: new Map([['Weapon 2', 'Rarity: RARE\nX\nOrnate Quiver\nImplicits: 0\n+10 to maximum Life'], ['Ring 1', LEGACY_RING]]) });
  assert.deepEqual(b.replace_items.map(x => x.slot), ['Ring 1']);
  assert.ok(b.unavailable_left.length <= 1);
});

test('gate: preexisting validation failures are not new, main link/resist caps/deficits are', () => {
  const baseline = { main_skill: { id: 'S' }, applied_supports: [{ id: 'A' }, { id: 'B' }], output: { FireResist: 75, ColdResist: 70 } };
  const ok = { calculation_id: 'x', main_skill: { id: 'S' }, applied_supports: [{ id: 'A' }, { id: 'B' }], output: { FireResist: 75, ColdResist: 70, CombinedDPS: 10 } };
  const state = { validation: { valid: false, failures: ['mechanic_x', 'item_unavailable_in_league'] }, checks: {} };
  const g = gateVerdict({ run: ok, state, baseline, baselineFailures: ['mechanic_x', 'item_unavailable_in_league'] });
  assert.deepEqual(g.reasons, ['validation:item_unavailable_in_league']);
  assert.deepEqual(g.preexisting, ['validation:mechanic_x']);
  const bad = gateVerdict({ run: { ...ok, applied_supports: [{ id: 'A' }], output: { FireResist: 60, ColdResist: 69, CombinedDPS: 10 } }, state: null, baseline });
  assert.ok(bad.reasons.includes('main_link_lost:B'));
  assert.ok(bad.reasons.includes('resist_below_baseline_cap:Fire:60<75'));
  assert.ok(bad.reasons.includes('resist_below_baseline_cap:Cold:69<70'));
  assert.equal(gateVerdict({ run: { error: 'x' }, baseline }).passed, false);
  assert.deepEqual(deltaOf({ damage: 90, ehp: 100, life: 10 }, { damage: 100, ehp: 100, life: 20 }), { damage_pct: -10, ehp_pct: 0, life: -10, chaos_resist_total: null });
});

test('proposals: unavailable slot applied through the gate, budget proposals round-robin and never quotes', () => {
  const plain = slot => `Rarity: RARE\n${slot}\nLeather Belt\nItem Level: 84\nImplicits: 1\n+30 to maximum Life\n+40 to maximum Life\n+30% to Fire Resistance`;
  const build = { slots: new Map([['Ring 1', LEGACY_RING], ['Belt', plain('B')], ['Ring 2', LEGACY_RING.replace('(17-23)', '(13-19)')]]) };
  const uniquesOf = ({ slot }) => ({ candidates: [1, 2].map(i => ({ id: `u-${slot}-${i}`, changes: { replace_items: [{ slot, text: `Rarity: UNIQUE\nUniq ${slot} ${i}\nLeather Belt\nImplicits: 0\n+${i}0 to maximum Life` }] }, generated: { name: `Uniq ${i}` } })) });
  const ctx = null; // no price db: uniques get unknown -> budget phase runs nothing priced
  const calls = [];
  const evaluate = changes => { calls.push(changes); return { run: { calculation_id: 'c' + calls.length, main_skill: { id: 'S' }, applied_supports: [], output: { CombinedDPS: 100, Life: 1000 } }, state: { validation: { valid: true, failures: [] }, checks: {} } }; };
  const r = proposeRareReplacements({ file: null, build, request: { budget: { amount: 100, currency: 'chaos' } }, ctx, baseline: { main_skill: { id: 'S' }, applied_supports: [], output: { CombinedDPS: 100, Life: 1000 } }, evaluate, maxCalcs: 3, uniquesOf });
  const ring = r.slots.find(s => s.slot === 'Ring 1');
  assert.equal(ring.target, 'unavailable_in_league');
  assert.equal(ring.selected, 'legalize-Ring1');
  assert.equal(r.counts.unavailable_replaced, 1);
  assert.deepEqual(r.applied.map(a => a.slot), ['Ring 1']);
  assert.equal(calls.length, 1, 'unknown-priced budget proposals are listed, not run');
  for (const s of r.slots.filter(s => s.target !== 'unavailable_in_league')) for (const c of s.candidates) { assert.equal(c.price.quote, false); assert.equal(c.price.price_class, 'unknown'); assert.equal(c.skipped, 'price_unknown'); }
  // Priced uniques (stub price db): round-robin, cap respected, budget proposals not applied without applyBudget.
  const priced = { snapshots: new Map() };
  const r2 = proposeRareReplacements({ file: null, build, request: { budget: { amount: 100, currency: 'chaos' } }, ctx: priced, baseline: { main_skill: { id: 'S' }, applied_supports: [], output: { CombinedDPS: 100 } },
    evaluate: changes => ({ run: { calculation_id: 'x', main_skill: { id: 'S' }, applied_supports: [], output: { CombinedDPS: 100 } }, state: { validation: { valid: true, failures: [] }, checks: {} } }), maxCalcs: 2, uniquesOf });
  assert.ok(r2.calcs.used <= 2);
  assert.deepEqual(r2.applied.map(a => a.slot), ['Ring 1']);
});

test('sockets carried to a replacement, legality summary of a state, request validation and guide detail', () => {
  assert.match(withSockets('Rarity: UNIQUE\nX\nBase\nImplicits: 0\n+1 to Y', 'R-R-R'), /Sockets: R-R-R\nImplicits: 0/);
  assert.match(withSockets('Rarity: UNIQUE\nX\nBase\nSockets: G\nImplicits: 0', 'R-R'), /Sockets: R-R\n/);
  const s = generatorItemLegality({ validation: { feasibility: { items: [{ slot: 'Ring 1', legality_status: 'unavailable_in_league', legality: { reasons: ['legacy'] } }, { slot: 'Belt', legality_status: 'unknown', legality: { reasons: ['u'] } }, { slot: 'Helmet', legality_status: 'pass', legality: { reasons: [] } }] } } });
  assert.deepEqual(s.counts, { unavailable_in_league: 1, unknown: 1, pass: 1 });
  assert.deepEqual(s.unavailable, [{ slot: 'Ring 1', reasons: ['legacy'] }]);
  const base = { schema: REQUEST_SCHEMA, classes: [{ ascendancy: 'Juggernaut' }], level: 90, map_tier: 16 };
  assert.throws(() => validateRequest({ ...base, acquisition_mode: 'steal' }), /acquisition_mode/);
  assert.throws(() => validateRequest({ ...base, craft_pricing: { k: { low: 2, high: 1, source: 's' } } }), /low <= high/);
  assert.throws(() => validateRequest({ ...base, rare_replacement: { apply_budget: 'yes' } }), /apply_budget/);
  assert.throws(() => validateRareReplacement({ max_calcs: 99 }), /max_calcs/);
  const ok = validateRequest({ ...base });
  assert.equal(ok.acquisition_mode, null); assert.equal(ok.craft_pricing, null); assert.equal(ok.rare_replacement, null);
  assert.equal(missingMandatoryText(['boss:uber', 'flasks_off', 'x'], [{ id: 'boss:uber', reason: 'calculation_limit', cost: 4, left: 1 }, { id: 'flasks_off', reason: 'not_planned' }]),
    'boss:uber (calculation_limit: cost 4, left 1); flasks_off (not_planned (options never planned it)); x (reason unknown)');
});
