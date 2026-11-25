import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dbRoot, projectRoot } from '../scripts/workspace.mjs';
import { robustnessReport, planScenarios } from '../scripts/design-robustness.mjs';

const xml = path.join(dbRoot, 'fixtures/fireball-control.xml');
const request = extra => ({ schema: 'poe-design-request/1', classes: [], level: 90, map_tier: 16, ...extra });

test('robustness: real PoB scenarios, per-scenario criteria, unknown is not pass', () => {
  const out = path.join(projectRoot, 'research/lab/designs/s6-robustness-test');
  const r = robustnessReport({ xml, out, budgetCalcs: 6, mapMods: ['exposure', 'no-such-mod'], bossTiers: ['map_boss'], unbuffed: false, burst: false, noFlasks: false,
    request: request({ minimum_requirements: { boss_dps: 1 }, mandatory: { mana_sustained: true, resistances_capped: true } }) });
  assert.equal(r.status, 'done');
  assert.equal(r.budget.used, 6);
  // Replay of the reopened XML matches; the gearless fixture fails the state requirements check, so the report fails.
  assert.equal(r.baseline.export.replay_match, true);
  assert.equal(r.baseline.export.valid, false);
  assert.ok(r.baseline.export.failures.includes('requirements'));
  assert.equal(r.summary.overall, 'fail');
  assert.ok(Array.isArray(r.baseline.engine_warnings));
  assert.deepEqual(r.scenarios.map(s => s.id), ['boss:map_boss', 'rare', 'map_mod:exposure']);
  const [boss, rare, exposure] = r.scenarios;
  assert.equal(boss.criteria.find(c => c.code === 'minimum_boss_dps').status, 'pass');
  assert.deepEqual(rare.not_applicable, ['minimum_boss_dps']);
  // The fixture has no gear: uncapped resistances fail everywhere.
  assert.equal(r.summary.criteria.mandatory_resistance_fire.status, 'fail');
  assert.equal(boss.status, 'fail');
  // Mana sustain is read from the scenario row itself (exposure changes the player); judged, not inherited.
  assert.equal(exposure.metrics.mana_sustain_basis, 'scenario');
  assert.ok(Number.isFinite(exposure.metrics.mana_sustain));
  assert.equal(exposure.criteria.find(c => c.code === 'mandatory_mana_sustained').status, exposure.metrics.mana_sustain >= 0 ? 'pass' : 'fail');
  assert.ok('recovery_pct' in exposure.vs_clean);
  assert.ok(exposure.vs_clean && exposure.verdict);
  // Map mods are stress scenarios by default: judged and reported, outside the mandatory summary.
  assert.deepEqual(r.scenarios.map(s => s.role), ['mandatory', 'mandatory', 'stress']);
  assert.equal(r.summary.stress.criteria.mandatory_mana_sustained.status, exposure.metrics.mana_sustain >= 0 ? 'pass' : 'fail');
  assert.deepEqual(r.summary.missing_mandatory, []);
  // Made mandatory explicitly, the stress result decides the requirement too (fail or unknown, never a silent pass).
  const all = robustnessReport({ xml, budgetCalcs: 6, mapMods: ['exposure'], bossTiers: ['map_boss'], unbuffed: false, burst: false, noFlasks: false, progression: false, mandatoryScenarios: 'all',
    request: request({ mandatory: { mana_sustained: true } }) });
  assert.notEqual(all.summary.criteria.mandatory_mana_sustained.status, 'pass');
  assert.ok(all.scenarios.every(s => s.role === 'mandatory'));
  assert.ok(r.omitted.some(o => o.id === 'map_mod:no-such-mod' && o.reason === 'unknown_map_mod'));
  assert.ok(r.omitted.some(o => o.id === 'progression' && o.reason === 'single_stage'));
  assert.ok(fs.existsSync(path.join(out, 'report.json')));
});

test('robustness: calculation limit gives a partial report with omitted scenarios', () => {
  const r = robustnessReport({ xml, budgetCalcs: 3, mapMods: ['exposure'], bossTiers: ['map_boss', 'uber'], unbuffed: false, progression: false,
    request: request({ minimum_requirements: { rare_dps: 1 } }) });
  assert.equal(r.status, 'partial');
  assert.equal(r.stop_reason, 'calculation_limit');
  assert.ok(r.budget.used <= 3);
  assert.deepEqual(r.scenarios.map(s => s.id), ['boss:map_boss']);
  assert.ok(['boss:uber', 'rare', 'map_mod:exposure'].every(id => r.omitted.some(o => o.id === id && o.reason === 'calculation_limit')));
  // rare_dps was never calculated: the requirement is not checked, so the summary cannot pass.
  assert.equal(r.summary.criteria.minimum_rare_dps.status, 'not_checked');
  assert.notEqual(r.summary.overall, 'pass');
  assert.deepEqual(r.summary.missing_mandatory, ['rare']);
});

test('map mod verdict includes sustained recovery loss', async () => {
  const { sweepVerdict } = await import('../scripts/analysis-encounter.mjs');
  const row = recovery => ({ vs_clean: { recovery_pct: recovery }, defence: { verdict: 'survives_hit' }, build_checks: [], modifiers: [{ method: 'pob_map_affix' }] });
  assert.equal(sweepVerdict(row(-10)).verdict, 'ok');
  assert.deepEqual(sweepVerdict(row(-60)), { verdict: 'caution', reasons: ['recovery -60%'] });
  assert.equal(sweepVerdict(row(-100)).verdict, 'avoid');
});

test('burst and no-flask boss scenarios are planned as stress; a build without flasks omits the latter', () => {
  const plan = planScenarios({ request: request({}), mapMods: [], bossTiers: ['map_boss'], unbuffed: false });
  assert.deepEqual(plan.scenarios.map(s => s.id), ['boss:map_boss', 'rare', 'boss:map_boss:burst', 'boss:map_boss:no_flasks']);
  const r = robustnessReport({ xml, budgetCalcs: 8, mapMods: [], bossTiers: ['map_boss'], unbuffed: false, progression: false, request: request({}) });
  assert.ok(r.omitted.some(o => o.id === 'boss:map_boss:no_flasks' && o.reason === 'no_flasks_in_build'));
  assert.equal(r.scenarios.find(s => s.id === 'boss:map_boss:burst').role, 'stress');
});
