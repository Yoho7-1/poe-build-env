import test from 'node:test';
import assert from 'node:assert/strict';
import { rewriteToRange, lineTemplate, legalizeItemText, legalizeBuildItems, gateVerdict, proposeRareReplacements, withSockets, generatorItemLegality, deltaOf, legalizeInactiveItemSets } from '../scripts/rare-replacement.mjs';
import { replacementCraftOptions, craftPriceFor } from '../scripts/rare-craft-price.mjs';
import { decodeBuild } from '../scripts/pob.mjs';
import { SCOREBOARD_TASKS } from '../scripts/scoreboard.mjs';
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

const okRun = (id = 'x') => ({ run: { calculation_id: id, main_skill: { id: 'S' }, applied_supports: [], output: { CombinedDPS: 100, Life: 1000 } }, state: { validation: { valid: true, failures: [] }, checks: {} } });
const BASELINE = { main_skill: { id: 'S' }, applied_supports: [], output: { CombinedDPS: 100, Life: 1000 } };
const plainRing = name => `Rarity: RARE\n${name}\nAmethyst Ring\nItem Level: 84\nImplicits: 1\n{tags:chaos,resistance}{range:1}+(13-19)% to Chaos Resistance\n+60 to maximum Life\n+30% to Fire Resistance`;

test('one unique passing in two slots is measured and counted once; the second slot moves on', () => {
  const build = { slots: new Map([['Ring 1', plainRing('A')], ['Ring 2', plainRing('B')]]) };
  const uniquesOf = ({ slot }) => ({ candidates: (slot === 'Ring 2' ? ['Same Loop', 'Other Loop'] : ['Same Loop']).map((n, i) => ({ id: `u-${slot}-${i}`, changes: { replace_items: [{ slot, text: `Rarity: UNIQUE\n${n}\nAmethyst Ring\nImplicits: 0\n+10 to maximum Life` }] }, generated: { name: n } })) });
  const marketPriceOf = (slot, text) => ({ price_class: 'market_reference', chaos: /Same/.test(text) ? 10 : 20, quote: false });
  const calls = [];
  const r = proposeRareReplacements({ file: null, build, request: { budget: { amount: 100, currency: 'chaos' } }, baseline: BASELINE, evaluate: c => { calls.push(c); return okRun('c' + calls.length); }, maxCalcs: 6, uniquesOf, marketPriceOf, neighbourLimit: 0, uniqueLimit: 2 });
  const ring2 = r.slots.find(s => s.slot === 'Ring 2');
  assert.match(ring2.candidates.find(c => c.name === 'Same Loop').skipped, /^unique_already_selected:Ring 1/);
  assert.equal(ring2.selected, 'u-Ring 2-1');
  assert.equal(r.counts.budget_with_passing_priced_proposal, 2);
  // Kit: both members fully priced (10 + 20 <= 100), measured together exactly once.
  assert.equal(r.kit.status, 'passed'); assert.equal(r.kit.evaluated, true); assert.equal(r.kit.price.market_reference_chaos, 30);
  assert.deepEqual(calls.at(-1).replace_items.map(x => x.slot).sort(), ['Ring 1', 'Ring 2']);
  assert.equal(calls.length, 3); assert.equal(r.counts.budget_kit, 'passed');
  // Over budget or lower-bound members: no kit call.
  const n = [];
  const over = proposeRareReplacements({ file: null, build, request: { budget: { amount: 25, currency: 'chaos' } }, baseline: BASELINE, evaluate: c => { n.push(c); return okRun(); }, maxCalcs: 6, uniquesOf, marketPriceOf, neighbourLimit: 0, uniqueLimit: 2 });
  assert.equal(over.kit.status, 'selection_sum_above_budget'); assert.equal(n.length, 2);
  const lower = () => ({ cost_class: 'craft_estimated', total: { low: 1, high: 5, complete: false, lower_bound_only_for: ['sockets'] }, best_route: 'r' });
  const m = [];
  const lb = proposeRareReplacements({ file: null, build, request: { budget: { amount: 100, currency: 'chaos' } }, baseline: BASELINE, evaluate: c => { m.push(c); return okRun(); }, maxCalcs: 6, uniquesOf: () => ({ candidates: [] }), craftPrice: lower, neighbourLimit: 1, uniqueLimit: 0 });
  assert.ok(lb.slots.every(s => s.candidates[0]?.price.price_class === 'craft_estimated'));
  assert.equal(lb.kit.status, 'not_fully_priced'); assert.equal(m.length, 2);
});

test('inactive item sets and orphans: legacy ranges rewritten in place, others removed, active set untouched', () => {
  const item = (id, text) => `\t\t<Item id="${id}">\n\t\t\t${text}\n\t\t\t<ModRange id="1" range="1"/>\n\t\t</Item>`;
  const synth = LEGACY_RING.replace('{tags:chaos,resistance}{range:1}+(17-23)% to Chaos Resistance', '{tags:life}+(20-30) to maximum Life (synth)');
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<PathOfBuilding>', '\t<Build level="90" className="Marauder" ascendClassName="Juggernaut" mainSocketGroup="1"/>', '\t<Items activeItemSet="1">',
    item(1, LEGACY_RING), item(2, LEGACY_RING), item(3, LEGACY_RING.replace('Test Loop', 'Orphan Loop')), item(4, 'Rarity: RARE\nX\nOrnate Quiver\nImplicits: 0\n+10 to maximum Life'),
    '\t\t<ItemSet id="1">', '\t\t\t<Slot itemId="1" name="Ring 1"/>', '\t\t</ItemSet>', '\t\t<ItemSet id="2">', '\t\t\t<Slot itemId="2" name="Ring 1"/>', '\t\t\t<Slot itemId="4" name="Weapon 2"/>', '\t\t</ItemSet>', '\t</Items>', '</PathOfBuilding>'].join('\n');
  const legalityOf = (text) => /Ornate Quiver/.test(text) ? { status: 'unavailable_in_league', reasons: ['base_not_released:unique_only'], unavailable: ['base_not_released:unique_only'] } : undefined;
  const r = legalizeInactiveItemSets(xml, { decode: decodeBuild, legalityOf: (t, s) => legalityOf(t) ?? defaultLegal(t, s) });
  assert.equal(r.changed, true);
  const by = Object.fromEntries(r.rows.map(x => [x.id, x.status]));
  assert.deepEqual(by, { 2: 'legalized_in_place', 3: 'legalized_in_place', 4: 'removed' });
  assert.match(r.xml, /<Item id="1">[\s\S]*?\(17-23\)/, 'active set item is not touched here');
  assert.equal((r.xml.match(/\(13-19\)/g) ?? []).length, 2);
  assert.doesNotMatch(r.xml, /Ornate Quiver/); assert.match(r.xml, /<Slot itemId="0" name="Weapon 2"\/>/);
  assert.match(r.xml, /<ModRange id="1" range="1"\/>/);
  assert.equal(legalizeInactiveItemSets(r.xml, { decode: decodeBuild, legalityOf: (t, s) => legalityOf(t) ?? defaultLegal(t, s) }).changed, false);
});
const defaultLegal = (t, s) => legalizeItemText(t, { slot: s }).before;

test('inactive sets and orphans: legality fail rares are removed, unknown and pass stay, active set untouched', () => {
  const item = (id, name) => `\t\t<Item id="${id}">\n\t\t\tRarity: RARE\n${name}\nPaua Ring\nImplicits: 0\n+10 to maximum Life\n\t\t</Item>`;
  const xml = ['<?xml version="1.0" encoding="UTF-8"?>', '<PathOfBuilding>', '\t<Build level="90" className="Marauder" ascendClassName="Juggernaut" mainSocketGroup="1"/>', '\t<Items activeItemSet="1">',
    item(1, 'Fail Active'), item(2, 'Fail Inactive'), item(3, 'Fail Orphan'), item(4, 'Unknown Inactive'), item(5, 'Pass Orphan'),
    '\t\t<ItemSet id="1">', '\t\t\t<Slot itemId="1" name="Ring 1"/>', '\t\t</ItemSet>', '\t\t<ItemSet id="2">', '\t\t\t<Slot itemId="2" name="Ring 1"/>', '\t\t\t<Slot itemId="4" name="Ring 2"/>', '\t\t</ItemSet>', '\t</Items>', '</PathOfBuilding>'].join('\n');
  const legalityOf = text => /Fail/.test(text) ? { status: 'fail', reasons: ['affix_group_conflict'], unavailable: [] } : /Unknown/.test(text) ? { status: 'unknown', reasons: ['not_in_base_pool'] } : { status: 'pass', reasons: [] };
  const r = legalizeInactiveItemSets(xml, { decode: decodeBuild, legalityOf });
  assert.deepEqual(Object.fromEntries(r.rows.map(x => [x.id, [x.status, x.reason]])), { 2: ['removed', 'legality_fail'], 3: ['removed', 'legality_fail'] });
  assert.deepEqual(r.rows[0].reasons, ['affix_group_conflict']);
  assert.match(r.xml, /Fail Active/); assert.match(r.xml, /Unknown Inactive/); assert.match(r.xml, /Pass Orphan/);
  assert.doesNotMatch(r.xml, /Fail Inactive|Fail Orphan/);
  assert.match(r.xml, /<Slot itemId="0" name="Ring 1"\/>/); assert.match(r.xml, /<Slot itemId="1" name="Ring 1"\/>/);
  assert.equal(legalizeInactiveItemSets(r.xml, { decode: decodeBuild, legalityOf }).changed, false);
});

test('craft pricing of replacements follows the request; scoreboard budget task asks for it', () => {
  assert.equal(replacementCraftOptions({}), null);
  assert.equal(replacementCraftOptions({ craft_pricing: { routes: 'basic' } }).routes, 'basic');
  assert.equal(replacementCraftOptions({ craft_pricing: { routes: 'basic' }, rare_replacement: { craft_price: false } }), null);
  assert.equal(replacementCraftOptions({ rare_replacement: { craft_price: true } }).routes, 'basic');
  let n = 0; const f = craftPriceFor({ routes: 'basic', episodes: 40, seed: 1, max_steps: 50, base_cost: 'snapshot', colours: 'any' }, null, (a, o) => { n++; return { o }; });
  assert.equal(f({ slot: 'X' }).o.colours, 'any'); f({ slot: 'X' }); assert.equal(n, 2, 'custom price functions are not memoised');
  const budgeted = SCOREBOARD_TASKS.filter(t => t.request.budget);
  assert.ok(budgeted.length >= 1);
  for (const t of budgeted) assert.deepEqual(t.request.craft_pricing, { routes: 'basic' });
  for (const t of SCOREBOARD_TASKS.filter(t => !t.request.budget)) assert.equal(t.request.craft_pricing, undefined);
});
