import test from 'node:test';
import assert from 'node:assert/strict';
import { triageSeed, repairMoves, mergeChanges, screenVerdict, repairReserve, reserveLedger, supportsByWeakness, requirementNames } from '../scripts/design-seed-repair.mjs';
import { baseSwapCandidates } from '../scripts/rare-replacement.mjs';
import { screenResourceFailure } from '../scripts/design-generate.mjs';

const gem = (name, extra = {}) => ({ id: name, name, is_support: false, types: [], minion_types: [], pob_known: true, eligibility: 'released_in_client', ...extra });
const sup = (name, extra = {}) => gem(name, { is_support: true, support_gem: {}, ...extra });
const gems = new Map([gem('Ground Slam', { types: ['Attack', 'Melee', 'Slam'] }), gem('Pride', { types: ['Aura', 'HasReservation'] }), gem('Clarity', { types: ['Aura', 'HasReservation'] }),
  gem('Phase Run'), sup('Pulverise'), sup('Ruthless'), sup('Lifetap'), sup('Inspiration'), sup('Arcane Surge', { support_gem: { allowed_types: ['Spell'] } }), sup('Enlighten')].map(g => [g.name, g]));
const g = (index, gemsList, extra = {}) => ({ index, label: '', slot: 'Helmet', enabled: true, source: null, gems: gemsList.map(([name, level = 20], k) => ({ index: k + 1, name, level, quality: 0, enabled: true })), ...extra });
const build = { main_socket_group: 3, slots: new Map(), groups: [g(1, [['Pride'], ['Enlighten', 3]]), g(2, [['Phase Run'], ['Lifetap'], ['Enlighten', 1], ['Enlighten', 2]], { slot: 'Weapon 1 Swap' }), g(3, [['Ground Slam'], ['Pulverise'], ['Ruthless']], { slot: 'Body Armour' })] };
const seed = (failures, boss = 7e6) => ({ id: 'x--seed', status: 'rejected', seed: { file: 's' }, failures, metrics: { boss_dps: boss } });

test('triage: repairable code, strength threshold and blockers', () => {
  const ok = triageSeed(seed([{ code: 'mana_not_sustained' }]), { best: { id: 'b', value: 8e5 } });
  assert.equal(ok.eligible, true); assert.deepEqual(ok.targets, ['mana_not_sustained']); assert.equal(ok.strength.ratio, 8.75);
  assert.equal(triageSeed(seed([{ code: 'mana_not_sustained' }], 1e6), { best: { id: 'b', value: 8e5 } }).reason, 'below_strength_threshold');
  assert.equal(triageSeed(seed([{ code: 'mana_not_sustained' }]), { best: null }).reason, 'no_passing_prototype');
  const blocked = triageSeed(seed([{ code: 'requirements_unmet' }, { code: 'mechanic_ci_life_recovery' }, { code: 'export_not_verified', detail: JSON.stringify({ differences: [], failures: ['requirements', 'item_structural_failure'] }) }]), { best: null });
  assert.equal(blocked.eligible, false); assert.deepEqual(blocked.blockers.sort(), ['export_not_verified:item_structural_failure', 'mechanic_ci_life_recovery']);
  // export_not_verified that only restates the repaired code is not a blocker
  assert.equal(triageSeed(seed([{ code: 'item_unavailable_in_league', slot: 'Weapon 2' }, { code: 'export_not_verified', detail: JSON.stringify({ differences: [], failures: ['item_unavailable_in_league'] }) }]), { best: null }).eligible, true);
  assert.equal(triageSeed({ ...seed([{ code: 'mana_not_sustained' }]), metrics: { boss_dps: null } }).reason, 'metric_unknown');
  assert.equal(triageSeed({ ...seed([{ code: 'mana_not_sustained' }]), seed: undefined }).reason, 'not_a_corpus_seed');
});

test('moves: support swap keeps the link size, skips link members and incompatible supports; aura to Clarity; enlighten', () => {
  const mana = repairMoves({ code: 'mana_not_sustained', build, gems, limit: 10 });
  const swaps = mana.filter(m => m.move === 'support_to_cost_support');
  // Lifetap in another group is still a candidate; Arcane Surge needs a spell.
  assert.deepEqual(swaps.map(m => m.detail.by), ['Lifetap', 'Inspiration']);
  assert.ok(swaps.every(m => m.changes.skills.groups[0].replace_gems.length === 1 && !m.changes.skills.groups[0].remove_gems));
  assert.deepEqual(mana.filter(m => m.move === 'aura_to_clarity').map(m => m.detail.replaced), ['Pride']);
  assert.deepEqual(mana.find(m => m.move === 'main_gem_level_down').detail, { gem: 'Ground Slam', from: 20, to: 16 });
  const en = repairMoves({ code: 'duplicate_enlighten', build, gems });
  assert.deepEqual(en[0].changes, { skills: { groups: [{ group: 2, remove_gems: [3] }] } });
  assert.equal(en[0].detail.kept_level, 2);
  // weakest by shadow probe: highest damage without it
  assert.equal(supportsByWeakness([{ name: 'A' }, { name: 'B' }], { probes: [{ name: 'A', without: { value: 5 } }, { name: 'B', without: { value: 9 } }] })[0].name, 'B');
});

test('moves: requirement names, under-level of a utility gem, item names have no gem move', () => {
  const detail = 'You do not meet the Dexterity requirement of Phase Run; You do not meet the Strength requirement of Svalinn, Girded Tower Shield';
  assert.deepEqual(requirementNames(detail), ['Phase Run', 'Svalinn, Girded Tower Shield']);
  const moves = repairMoves({ code: 'requirements_unmet', failure: { detail }, build, gems, limit: 10 });
  assert.deepEqual(moves.filter(m => m.move === 'underlevel_utility_gem').map(m => m.detail.to), [16, 10, 1]);
  assert.equal(moves.filter(m => m.move === 'drop_utility_gem').length, 1);
  assert.ok(moves.every(m => m.detail.gem === 'Phase Run'));
});

test('mergeChanges: items by slot, group edits concatenated, same gem twice is a conflict', () => {
  const a = { replace_items: [{ slot: 'Ring 1', text: 'a' }], skills: { groups: [{ group: 2, remove_gems: [3] }] } };
  const m = mergeChanges(a, { replace_items: [{ slot: 'Ring 1', text: 'b' }], skills: { groups: [{ group: 2, replace_gems: [{ gem: 1, name: 'Clarity' }] }] } });
  assert.deepEqual(m.replace_items, [{ slot: 'Ring 1', text: 'b' }]);
  assert.deepEqual(m.skills.groups, [{ group: 2, remove_gems: [3], replace_gems: [{ gem: 1, name: 'Clarity' }] }]);
  assert.equal(mergeChanges(a, { skills: { groups: [{ group: 2, replace_gems: [{ gem: 3, name: 'X' }] }] } }), null);
});

test('screenVerdict: target must go, no new deficit', () => {
  const run = (o, warnings = []) => ({ output: { FullDPS: 100, TotalDPS: 100, ...o }, engine_warnings: warnings, main_skill: {}, selection: {} });
  const fixed = screenVerdict({ code: 'mana_not_sustained', run: run({ ManaRegenRecovery: 50, ManaCost: 10, ManaUnreserved: 100 }), before: { deficits: new Set(['mana']), unmet: new Set() } });
  assert.equal(fixed.reasons.some(r => r.startsWith('new_unmet')), false);
  const unmet = screenVerdict({ code: 'mana_not_sustained', run: run({}, ['You do not meet the Strength requirement of Pride']), before: { deficits: new Set(), unmet: new Set() } });
  assert.ok(unmet.reasons.includes('new_unmet:Pride'));
  assert.deepEqual(screenVerdict({ code: 'mana_not_sustained', run: { error: 'x' } }).reasons, ['pob_error']);
});

test('screenResourceFailure rejects physical socket overflow warnings', () => {
  assert.equal(screenResourceFailure({ engine_warnings: ['You have too many gems in your Body Armour slot'] }), 'structural_or_payment_warning');
  assert.equal(screenResourceFailure({ engine_warnings: ['This item has no sockets'] }), 'structural_or_payment_warning');
  assert.equal(screenResourceFailure({ engine_warnings: [] }), null);
});

test('baseSwapCandidates: unreleased base -> released bases of the class, re-appraised', () => {
  const text = ['Rarity: RARE', 'Brood Skewer', 'Ornate Quiver', 'Item Level: 88', 'LevelReq: 68', 'Implicits: 1', 'Item sells for much more to vendors', '+140 to maximum Life', '52% increased Projectile Speed'].join('\n');
  const s = baseSwapCandidates(text, { slot: 'Weapon 2', limit: 2 });
  assert.equal(s.candidates.length, 2);
  for (const c of s.candidates) {
    assert.equal(c.source, 'released_base_swap'); assert.notEqual(c.legality, 'unavailable_in_league'); assert.notEqual(c.legality, 'fail');
    assert.match(c.text, /\nImplicits: 1\n/); assert.ok(!c.text.includes('Ornate Quiver')); assert.ok(c.text.includes('+140 to maximum Life'));
  }
  assert.equal(baseSwapCandidates(text.replace('Ornate Quiver', 'Primal Arrow Quiver')).omitted[0].reason, 'base_released');
});

test('repairReserve: share of the budget, capped, off when disabled', () => {
  assert.equal(repairReserve(160), 16); assert.equal(repairReserve(1000), 16); assert.equal(repairReserve(60), 6);
  assert.equal(repairReserve(160, { enabled: false }), 0); assert.equal(repairReserve(160, { max_calcs: 8 }), 8);
});

test('reserveLedger: seeds keep their no-reserve share, scratch jobs pay the reserve', () => {
  const jobs = [{ kind: 'seed', weight: 2 }, { kind: 'scratch', weight: 1 }, { kind: 'seed', weight: 2 }, { kind: 'scratch', weight: 1 }];
  const run = (reserve, left) => { const l = reserveLedger(reserve, jobs); let w = 6; return jobs.map(j => { const f = l.fair(j, left, w); left -= f; w -= j.weight; return f; }); };
  const without = run(0, 116), withReserve = run(16, 100);
  for (const i of [0, 2]) assert.ok(Math.abs(withReserve[i] - without[i]) < 1e-9);
  assert.ok(Math.abs((without[1] + without[3]) - (withReserve[1] + withReserve[3]) - 16) < 1e-9);
  assert.ok(Math.abs(withReserve.reduce((a, b) => a + b, 0) - 100) < 1e-9);
});
