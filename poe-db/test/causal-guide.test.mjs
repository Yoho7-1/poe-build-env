import test from 'node:test';
import assert from 'node:assert/strict';
import {prototypeGuide} from '../scripts/design-workflow.mjs';

// Minimal fields copied from a scoreboard task (slayer-cyclone); resource fields of the newer model added.
const report = () => ({
 status: 'unconfirmed',
 build: {ascendancy: 'Slayer', level: 95, main_gems: [{name: 'Cyclone', level: 20, quality: 20}, {name: 'Melee Physical Damage', level: 20, quality: 20}]},
 metrics: {boss_dps: 155333, rare_dps: 195211, dps_scope: 'player', boss_ttk_s: null, weakest_max_hit: 6133, weakest_type: 'Chaos', ehp: 15387,
  hits_to_die_rare: 7.68, life: 6440, resists: {fire: 76, cold: 75, lightning: 75, chaos: -5}, mana_sustain: 78.1, mana_sustain_continuous: -12.4,
  life_cost_sustain: null, resource_use_rate: 2, clear_score: 2.5, explosions: [{source: 'Devastator', chance: 15, pct_life: 10, type: 'Physical'}]},
 prototype_gate: {eligible: true, certified: false, within_budget: false, unknown_checks: ['items'], failed_checks: []},
 budget: {status: 'unconfirmed', budget_chaos: null, exact_chaos: {low: 0, high: 0}, estimated_chaos: {low: 0, high: 0}, unknown: [{id: 'item:Weapon 1', reasons: ['variant_quote_missing']}, {id: 'item:Helmet', reasons: ['variant_quote_missing']}]},
 robustness: {status: 'done', overall: 'not_checked', summary: {overall: 'not_checked', criteria: {}, missing_mandatory: [], map_mods_to_avoid: ['map_mod:profane'], map_mods_caution: ['map_mod:exposure']}},
});
const state = () => ({
 scenario: {name: 'sustained'},
 checks: {tree: {status: 'pass', used: 116, available: 118}, items: {status: 'unknown', unparsed: 0}, resources: {status: 'pass', mana_unreserved: 374, mana_cost: 6, mana_sustain: 78.1, basis: 'sustained mana without flask-only recovery claims'}, scenarios: {status: 'pass', name: 'sustained'}},
 validation: {
  mechanics: {counts: {fail: 1, unknown: 1, pass: 1}, checks: [
   {id: 'curse_limit', status: 'pass', evidence: 'ok'},
   {id: 'eb_mom_shared_pool', status: 'fail', evidence: 'Shared pool drains below cost.'},
   {id: 'ci_life_recovery', status: 'unknown', evidence: 'Field recoup missing.'}]},
  engine_warnings: ['You have eligible items missing an anoint: Amulet'],
  unparsed_item_modifiers: [{line: 'Used when Charges reach full', slot: 'Flask 2', unparsed: 'Used when Charges reach full'}],
  unparsed_custom_mods: [],
  applied_supports: [{id: 'SupportMeleePhysicalDamage', level: 20, name: 'Melee Physical Damage', quality: 30}],
 },
});
const section = (g, title) => {const i = g.indexOf('## ' + title); assert.ok(i >= 0, 'section ' + title); const j = g.indexOf('\n## ', i + 3); return g.slice(i, j < 0 ? undefined : j);};

test('causal guide has every section', () => {
 const g = prototypeGuide(report(), state());
 for (const t of ['Навык и supports', 'Урон и область метрик', 'Ресурсы', 'Защита', 'Проверки', 'Механики', 'Диагностика PoB', 'Robustness', 'Стоимость и компромиссы', 'Стадии', 'Следующие шаги']) section(g, t);
 assert.match(section(g, 'Стадии'), /Campaign\/progression: omitted/);
});

test('numbers equal source fields and carry their reference', () => {
 const r = report(), s = state(), g = prototypeGuide(r, s);
 assert.match(section(g, 'Навык и supports'), /Cyclone 20\/20/);
 assert.match(section(g, 'Навык и supports'), /Melee Physical Damage 20\/30/);
 const dmg = section(g, 'Урон и область метрик');
 assert.ok(dmg.includes('155333 (`metrics.boss_dps`)'));
 assert.ok(dmg.includes('195211 (`metrics.rare_dps`)'));
 assert.ok(dmg.includes('player (`metrics.dps_scope`)'));
 const res = section(g, 'Ресурсы');
 assert.ok(res.includes('78.1 (`metrics.mana_sustain`)'));
 assert.ok(res.includes('-12.4 (`metrics.mana_sustain_continuous`)'));
 assert.ok(res.includes('2 (`metrics.resource_use_rate`)'));
 assert.ok(res.includes('unknown (`metrics.life_cost_sustain`)'));
 assert.match(res, /одной цели/);
 const def = section(g, 'Защита');
 for (const [v, f] of [[15387, 'ehp'], [6133, 'weakest_max_hit'], ['Chaos', 'weakest_type'], [6440, 'life'], [-5, 'resists.chaos'], [76, 'resists.fire']]) assert.ok(def.includes(`${v} (\`metrics.${f}\`)`), f);
 const chk = section(g, 'Проверки');
 assert.match(chk, /items: unknown/);
 assert.doesNotMatch(chk, /tree: pass/);
 const mech = section(g, 'Механики');
 assert.match(mech, /eb_mom_shared_pool: fail — Shared pool drains below cost\./);
 assert.match(mech, /ci_life_recovery: unknown — Field recoup missing\./);
 assert.doesNotMatch(mech, /curse_limit/);
 const diag = section(g, 'Диагностика PoB');
 assert.match(diag, /missing an anoint: Amulet/);
 assert.match(diag, /Flask 2: Used when Charges reach full/);
 const rob = section(g, 'Robustness');
 assert.match(rob, /not_checked/);
 assert.match(rob, /map_mod:profane/);
 const cost = section(g, 'Стоимость и компромиссы');
 assert.ok(cost.includes('2 (`budget.unknown.length`)'));
 assert.match(cost, /не равна нулю/);
 const next = section(g, 'Следующие шаги');
 assert.match(next, /items/);
 assert.match(next, /eb_mom_shared_pool/);
 assert.match(next, /mana_sustain_continuous/);
});

test('missing fields become unknown, never zero', () => {
 const r = report(); delete r.metrics.ehp; delete r.metrics.resists; r.budget = null; r.robustness = undefined;
 const s = state(); delete s.validation;
 const g = prototypeGuide(r, s);
 assert.ok(section(g, 'Защита').includes('unknown (`metrics.ehp`)'));
 assert.ok(section(g, 'Защита').includes('unknown (`metrics.resists.fire`)'));
 assert.match(section(g, 'Механики'), /unknown/);
 assert.match(section(g, 'Диагностика PoB'), /unknown/);
 assert.match(section(g, 'Robustness'), /omitted/);
 assert.match(section(g, 'Стоимость и компромиссы'), /unknown/);
 assert.doesNotMatch(g, /undefined|NaN|\[object Object\]/);
});
