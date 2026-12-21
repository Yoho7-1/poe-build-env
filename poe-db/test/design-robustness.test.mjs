import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dbRoot, projectRoot } from '../scripts/workspace.mjs';
import { robustnessReport, planScenarios } from '../scripts/design-robustness.mjs';

const xml = path.join(dbRoot, 'fixtures/fireball-control.xml');
const request = extra => ({ schema: 'poe-design-request/1', classes: [], level: 90, map_tier: 16, ...extra });

test('all mandatory scenarios cannot be complete while the requested scenario sweep is partial',()=>{
 const r=robustnessReport({xml,budgetCalcs:3,mapMods:['exposure'],bossTiers:['map_boss','uber'],unbuffed:false,progression:false,mandatoryScenarios:'all',request:request({minimum_requirements:{life:1}})});
 assert.equal(r.status,'partial');assert.equal(r.request_assessment.status,'partial');
});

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
  assert.deepEqual(r.summary.missing_mandatory_detail.map(d => [d.id, d.reason]), [['rare', 'calculation_limit']]);
  assert.deepEqual(r.request_assessment.missing_mandatory_detail, r.summary.missing_mandatory_detail);
  // Mandatory scenarios run before stress ones: with one calculation left the mandatory rare is calculated.
  const first = robustnessReport({ xml, budgetCalcs: 3, mapMods: ['exposure'], bossTiers: ['map_boss', 'uber'], unbuffed: false, progression: false, mandatoryScenarios: ['rare'],
    request: request({ minimum_requirements: { rare_dps: 1 } }) });
  assert.deepEqual(first.scenarios.map(s => s.id), ['rare']);
  assert.deepEqual(first.summary.missing_mandatory, []);
});

test('map mod verdict includes sustained recovery loss', async () => {
  const { sweepVerdict } = await import('../scripts/analysis-encounter.mjs');
  const row = recovery => ({ vs_clean: { recovery_pct: recovery }, defence: { verdict: 'survives_hit' }, build_checks: [], modifiers: [{ method: 'pob_map_affix' }] });
  assert.equal(sweepVerdict(row(-10)).verdict, 'ok');
  assert.deepEqual(sweepVerdict(row(-60)), { verdict: 'caution', reasons: ['recovery -60%'] });
  assert.equal(sweepVerdict(row(-100)).verdict, 'avoid');
});

test('burst and no-flask boss scenarios are planned as stress; a build without flasks omits the latter', () => {
  const plan = planScenarios({ request: request({}), mapMods: [], bossTiers: ['map_boss'], unbuffed: false, partialFlasks: false });
  assert.deepEqual(plan.scenarios.map(s => s.id), ['boss:map_boss', 'rare', 'boss:map_boss:burst', 'boss:map_boss:no_flasks']);
  const r = robustnessReport({ xml, budgetCalcs: 8, mapMods: [], bossTiers: ['map_boss'], unbuffed: false, progression: false, request: request({}) });
  assert.ok(r.omitted.some(o => o.id === 'boss:map_boss:no_flasks' && o.reason === 'no_flasks_in_build'));
  assert.equal(r.scenarios.find(s => s.id === 'boss:map_boss:burst').role, 'stress');
});

// ---- S6 partial flask uptime (phase 2). Until design-robustness.mjs exports these, the tests are todo, not failures.
// Rows mirror the proposed worker field result.flask_report (PoB ItemsTab tooltip; docs/dev/archive/progress-20261130/s6-flask-uptime.md).
const R = await import('../scripts/design-robustness.mjs');
const uptimeReady = typeof R.flaskUptime === 'function' ? false : 'phase 2: flaskUptime not implemented yet';
const flask = extra => ({ slot: 'Flask 1', name: 'Granite Flask', base: 'Granite Flask', rarity: 'NORMAL', kind: 'utility', slot_active: true, env_active: true, constant: null,
  tooltip: { uptime_avg_pct: 24, uptime_min_pct: 20, uptime_full: false, charges_generated_per_s: 0.67 }, unsupported_lines: [], ...extra });

test('flask uptime: PoB tooltip line is parsed as PoB prints it', { todo: uptimeReady }, () => {
  assert.deepEqual(R.parseFlaskUptimeLine('Flask uptime: 24% average, 20% minimum'), { uptime_avg_pct: 24, uptime_min_pct: 20, uptime_full: false });
  assert.deepEqual(R.parseFlaskUptimeLine('Flask uptime: 100%'), { uptime_avg_pct: 100, uptime_min_pct: 100, uptime_full: true });
  assert.equal(R.parseFlaskUptimeLine('Lasts 7.20 Seconds'), null);
});

test('flask uptime: full, constant, lower bound and unknown; never a guessed 100% or 0%', { todo: uptimeReady }, () => {
  // Generation alone sustains the flask (PoB minimum 100%): established.
  const full = R.flaskUptime(flask({ tooltip: { uptime_avg_pct: 100, uptime_min_pct: 100, uptime_full: true, charges_generated_per_s: 3 } }));
  assert.deepEqual([full.uptime, full.status, full.source], [1, 'full_from_generation', 'pob_item_tooltip']);
  // Mageblood: PoB applies the flask regardless of the slot toggle; its tooltip still prints a generation-only 0%.
  const mb = R.flaskUptime(flask({ rarity: 'MAGIC', slot_active: false, constant: 'mageblood', tooltip: { uptime_avg_pct: 0, uptime_min_pct: 0, uptime_full: false, charges_generated_per_s: 0 } }));
  assert.deepEqual([mb.uptime, mb.status, mb.source], [1, 'constant', 'pob_env_mageblood']);
  // Partial generation: only a lower bound; kill/crit/hit charges are outside PoB, so uptime itself is unknown.
  const lb = R.flaskUptime(flask());
  assert.equal(lb.uptime, null);
  assert.equal(lb.status, 'lower_bound');
  assert.equal(lb.lower_bound, 0.2);
  assert.equal(lb.generation_average, 0.24);
  assert.ok(lb.reasons.includes('charges_from_kills_crits_hits_not_modelled'));
  // No generation: PoB prints 0%/0%, which is not a measured 0.
  const none = R.flaskUptime(flask({ tooltip: { uptime_avg_pct: 0, uptime_min_pct: 0, uptime_full: false, charges_generated_per_s: 0 } }));
  assert.deepEqual([none.uptime, none.status, none.lower_bound], [null, 'unknown', 0]);
  // Recovery flask: PoB reports no uptime.
  const life = R.flaskUptime(flask({ kind: 'life', base: 'Divine Life Flask', tooltip: null }));
  assert.deepEqual([life.uptime, life.status], [null, 'unknown']);
  assert.ok(life.reasons.includes('pob_reports_no_uptime'));
  // Inactive in the XML: not part of the baseline, uptime not claimed.
  const off = R.flaskUptime(flask({ slot_active: false, env_active: false }));
  assert.deepEqual([off.uptime, off.status], [null, 'inactive_in_xml']);
  // Enchant automation is reported (PoB: "Not supported in PoB yet") but does not raise uptime.
  const auto = R.flaskUptime(flask({ unsupported_lines: ['Used when Charges reach full'] }));
  assert.deepEqual(auto.automation, [{ line: 'Used when Charges reach full', modelled: false }]);
  assert.equal(auto.uptime, null);
  // A row without the tooltip field (old worker) is unknown, never full.
  assert.equal(R.flaskUptime({ slot: 'Flask 2', slot_active: true, env_active: true }).uptime, null);
});

test('partial flask scenario: only uncertain active flasks are switched off; planned as stress', { todo: uptimeReady }, () => {
  const rows = [flask({ slot: 'Flask 1' }), flask({ slot: 'Flask 2', tooltip: { uptime_avg_pct: 100, uptime_min_pct: 100, uptime_full: true } }),
    flask({ slot: 'Flask 3', rarity: 'MAGIC', slot_active: false, constant: 'mageblood' }), flask({ slot: 'Flask 4', slot_active: false, env_active: false })];
  const texts = new Map([['Flask 1', 'T1'], ['Flask 2', 'T2'], ['Flask 3', 'T3'], ['Flask 4', 'T4']]);
  const flasks = rows.map(R.flaskUptime);
  assert.deepEqual(R.partialFlaskChanges(flasks, texts), { replace_items: [{ slot: 'Flask 1', text: 'T1', active: false }] });
  // Nothing uncertain: the scenario would equal the baseline.
  assert.deepEqual(R.partialFlaskChanges(flasks.slice(1), texts), { replace_items: [] });
  const plan = R.planScenarios({ request: request({}), mapMods: [], bossTiers: ['map_boss'], unbuffed: false, burst: false, noFlasks: false, partialFlasks: true });
  const s = plan.scenarios.find(x => x.id === 'boss:map_boss:partial_flasks');
  assert.ok(s && s.flasksPartial && s.playerChanged);
  assert.ok(R.DEFAULT_MANDATORY_SCENARIOS.includes(s.id)); // E2: mandatory scenarios use guaranteed flasks
  assert.ok(!R.planScenarios({ request: request({}), mapMods: [], bossTiers: ['map_boss'], partialFlasks: false }).scenarios.some(x => x.id === 'boss:map_boss:partial_flasks'));
});

test('partial flask approximation: time-weighted only for one uncertain flask with a lower bound', { todo: uptimeReady }, () => {
  const one = [R.flaskUptime(flask())];
  const a = R.partialUptimeApprox({ fullDps: 1000, partialDps: 600, flasks: one });
  assert.equal(a.basis, 'approximation');
  // Time average with the flask on for u of the time, u in [lower_bound, 1]: [600 + 0.2*400, 1000].
  assert.deepEqual(a.average_dps_range, [680, 1000]);
  const two = [R.flaskUptime(flask()), R.flaskUptime(flask({ slot: 'Flask 2' }))];
  assert.deepEqual(R.partialUptimeApprox({ fullDps: 1000, partialDps: 600, flasks: two }), { basis: 'approximation', average_dps_range: null, reason: 'several_uncertain_flasks' });
  assert.equal(R.partialUptimeApprox({ fullDps: null, partialDps: 600, flasks: one }).average_dps_range, null);
});

test('partial flask scenario on a real XML: PoB numbers, uptime per flask, mandatory role (E2)', { todo: uptimeReady }, async () => {
  const { runPob } = await import('../scripts/pob.mjs');
  fs.mkdirSync(path.join(projectRoot, 'research/lab/designs'), { recursive: true });
  const dir = fs.mkdtempSync(path.join(projectRoot, 'research/lab/designs/s6-flask-uptime-'));
  try {
    const withFlasks = path.join(dir, 'flasks.xml');
    runPob({ input: fs.readFileSync(xml), changes: { replace_items: [
      { slot: 'Belt', text: 'Rarity: RARE\nProbe Belt\nLeather Belt\nFlasks gain 2 charges every 3 seconds\n' },
      { slot: 'Flask 1', text: 'Rarity: NORMAL\nDiamond Flask\nQuality: 20\n', active: true },
      { slot: 'Flask 2', text: 'Rarity: NORMAL\nDivine Life Flask\nQuality: 20\n', active: true }] }, saveXml: withFlasks });
    const r = robustnessReport({ xml: withFlasks, budgetCalcs: 8, mapMods: [], bossTiers: ['map_boss'], unbuffed: false, burst: false, noFlasks: false, progression: false, partialFlasks: true, request: request({}) });
    // flask_report runs PoB tooltips in the baseline; the export replay (without it) still matches.
    assert.equal(r.baseline.export.replay_match, true);
    const f = r.baseline.flasks;
    // Probe in PoB 2.68.1: Diamond Flask 7.2 s, 20 of 40 charges, 0.67/s generated -> "24% average, 20% minimum".
    assert.deepEqual([f.find(x => x.slot === 'Flask 1').status, f.find(x => x.slot === 'Flask 1').lower_bound], ['lower_bound', 0.2]);
    assert.equal(f.find(x => x.slot === 'Flask 2').uptime, null);
    const s = r.scenarios.find(x => x.id === 'boss:map_boss:partial_flasks');
    assert.equal(s.role, 'mandatory'); // E2: the map boss is judged with guaranteed flasks only
    assert.deepEqual([...s.flasks_off].sort(), ['Flask 1', 'Flask 2']);
    assert.ok(Number.isFinite(s.metrics.boss_dps));
    assert.equal(s.approximation.basis, 'approximation');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('flask_report: opt-in worker field; Mageblood flasks are constant even with the slot toggle off', { todo: uptimeReady }, async () => {
  const { runPob } = await import('../scripts/pob.mjs');
  const changes = { flask_report: true, replace_items: [
    { slot: 'Belt', text: 'Rarity: UNIQUE\nMageblood\nHeavy Belt\nLeftmost 4 Magic Utility Flasks constantly apply their Flask Effects to you\n' },
    { slot: 'Flask 1', text: 'Rarity: MAGIC\nDiamond Flask of Probe\nDiamond Flask\nQuality: 20\n10% increased Duration\n', active: false },
    { slot: 'Flask 2', text: 'Rarity: NORMAL\nQuicksilver Flask\nQuality: 20\n', active: false }] };
  const run = runPob({ input: fs.readFileSync(xml), changes });
  assert.equal(run.flask_report_error, undefined);
  const [mb, qs] = run.flask_report.map(r => R.flaskUptime(R.flaskRowFromReport(r)));
  assert.deepEqual([mb.slot, mb.status, mb.uptime], ['Flask 1', 'constant', 1]);
  assert.deepEqual([qs.slot, qs.status, qs.uptime], ['Flask 2', 'inactive_in_xml', null]);
  // Without the flag the answer has no flask_report field (existing behaviour unchanged).
  assert.ok(!('flask_report' in runPob({ input: fs.readFileSync(xml), changes: { replace_items: changes.replace_items } })));
});
