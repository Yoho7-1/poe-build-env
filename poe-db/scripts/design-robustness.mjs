import {createHash} from 'node:crypto';
// S6 first slice: bounded robustness / progression check of an already finished design XML.
// Every number comes from existing modules (pob runPob, analysis-encounter, analysis-progression, design-metrics,
// design-state, mechanic-validate); this module only plans scenarios, bounds the calculation count through
// calculation-control and applies the request criteria of design-blueprint per scenario. PoB numbers are
// conditional calculations, not game tests. Unknown never passes a mandatory criterion.
import fs from 'node:fs';
import path from 'node:path';
import { projectRoot, flags, readJson, atomicJson } from './workspace.mjs';
import { runPob } from './pob.mjs';
import { analyzeEncounter, sweepVerdict } from './analysis-encounter.mjs';
import { analyzeProgression } from './analysis-progression.mjs';
import { loadEnemyDb, bandOfTier } from './enemy-db.mjs';
import { summarise } from './design-metrics.mjs';
import * as B from './design-blueprint.mjs';
import { calculationControl, withCalculationControl } from './calculation-control.mjs';
import { calculatedState, verifyStateExport } from './design-state.mjs';
import { validatePrototype, specFromInspect } from './mechanic-validate.mjs';
import { inspectBuild } from './pob.mjs';
import { treeSpecFields } from './tree-graph.mjs';
import { readBuild } from './analysis-candidates.mjs';
import { loadGems } from './design-generate.mjs';
import { defaultConcurrency } from './analysis-engine.mjs';

export const ROBUSTNESS_SCHEMA = 'poe-design-robustness/1';
// Bounded default set of common dangerous map mods that PoB models (pob_map_affix / translated).
// Thorns, ground effects and on-death effects are not modelled by PoB and are listed separately.
export const DEFAULT_MAP_MODS = ['deadliness', 'exposure', 'elemental-weakness', 'vulnerability', 'smothering', 'stasis', 'profane', 'resistant'];
export const DEFAULT_BOSS_TIERS = ['map_boss', 'pinnacle', 'uber'];
// Request minimums are defined on the same encounters design-generate checks: the map boss and rare
// of request.map_tier. Other scenarios are stress tests: judged and reported, but they decide the
// overall verdict only when the caller makes them mandatory explicitly.
// E2 (26.11.2026): mandatory scenarios use only flasks of established uptime (PoB tooltip / Mageblood). When the
// twin is omitted because it would equal the clean scenario (no flasks, all established), the clean one decides.
export const DEFAULT_MANDATORY_SCENARIOS = ['boss:map_boss:partial_flasks', 'rare:partial_flasks'];
const EQUIVALENT_TWIN = new Set(['no_flasks_in_build', 'all_active_flasks_established_uptime']);
export function resolveMandatory(list, omitted) {
  if (list === 'all') return list;
  return list.map(id => id.endsWith(':partial_flasks') && omitted.some(o => o.id === id && EQUIVALENT_TWIN.has(o.reason)) ? id.slice(0, -':partial_flasks'.length) : id);
}
export const NOT_CHECKED = [
  { aspect: 'on_kill_absent', reason: 'sustained scenario already disables Killed Recently and Onslaught; other on-kill sources are not enumerated' },
  { aspect: 'flask_uptime', reason: 'flask uptime comes from the PoB item tooltip (passive charge generation only): charges from kills, crits and hits and "Used when" enchant automation are not modelled; partial_flasks keeps only flasks with established uptime (PoB numbers), the time-weighted DPS range is an approximation' },
  { aspect: 'burst_overlap', reason: 'the burst scenario is the imported peak configuration; it does not prove that its effects overlap in play' },
  { aspect: 'acquisition_order', reason: 'order of item purchases between stages is not derived; only stages saved in the XML are checked' },
  { aspect: 'thorns_ground_on_death', reason: 'reflect, ground degen and on-death effects are outside PoB; see build_checks per scenario' }
];
const disclaimer = 'Bounded PoB robustness check of one XML against modelled enemies: conditional calculations, not game tests. Unknown metrics never pass a mandatory criterion.';

const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const rel = p => path.relative(projectRoot, path.resolve(p)).split(path.sep).join('/');
// The same typing design-generate applies to final groups before counting buttons.
const typedGroups = (groups, gems) => { const byName = new Map([...gems.values()].filter(g => !g.is_support).map(g => [g.name, g]));
  return groups.filter(g => g.enabled && !g.source).map(g => ({ ...g, gems: g.gems.filter(x => x.enabled).map(x => ({ ...x, types: byName.get(x.name)?.types ?? null, role: /Curse/i.test(g.label ?? '') ? 'enabler_auto' : null })) })); };

// Request criteria this module can judge; codes match B.hardFilters.
export function requestCriteria(request) {
  const out = [];
  if (request.buttons?.max != null) out.push('buttons_limit');
  for (const [k, v] of Object.entries(request.minimum_requirements ?? {})) if (v != null) out.push('minimum_' + k);
  if (request.mandatory?.mana_sustained) out.push('mandatory_mana_sustained');
  if (request.mandatory?.resistances_capped) out.push(...['fire', 'cold', 'lightning'].map(t => 'mandatory_resistance_' + t));
  return out;
}

// Metrics of one scenario: the baseline summary with every enemy- or mod-dependent value taken from the scenario row.
// Player-side values the encounter row does not report (mana sustain) are carried only when the scenario changes
// nothing on the player; otherwise they become null (unknown).
import {components} from './design-objectives.mjs';
export function scenarioMetrics(base, row, { kind, playerChanged }) {
  const d = row.defence, dmg = row.damage;
  const res = [d.resists?.fire, d.resists?.cold, d.resists?.lightning].map(num);
  const hits = Object.values(d.max_hit ?? {}).filter(v => v != null);
  return { ...base, ...components(), ...row.components, target_config:null, dps: dmg.best_dps ?? null, boss_dps: kind === 'boss' ? dmg.best_dps ?? null : null, rare_dps: kind === 'rare' ? dmg.best_dps ?? null : null,
    dps_scope: dmg.scope, dps_basis: dmg.dps_basis, boss_ttk_s: kind === 'boss' ? dmg.time_to_kill_s : null, boss_ttk_range_s: kind === 'boss' ? dmg.time_to_kill_range_s : null,
    ehp: d.ehp ?? null, weakest_max_hit: hits.length ? Math.min(...hits) : null, weakest_type: d.weakest_type ?? null, max_hit: d.max_hit ?? null,
    hits_to_die: d.hits_to_die ?? null, hits_to_die_rare: kind === 'rare' ? d.hits_to_die ?? null : null, hits_to_die_boss: kind === 'boss' ? d.hits_to_die ?? null : null, hit_verdict: d.verdict ?? null, life: d.pool?.life ?? null, energy_shield: d.pool?.energy_shield ?? null,
    resists: { ...d.resists }, resists_capped: Math.min(...res.map(v => v ?? -100)),
    life_cost_sustain:d.resources?.life?.cost_per_s>0?num(d.resources.life.net):null,
    es_cost_sustain:d.resources?.es?.cost_per_s>0?num(d.resources.es.net):null,
    // Scenario rows now report mana; the baseline value is used only for unchanged players without a row value.
    mana_sustain: num(d.mana?.sustain) ?? (playerChanged ? null : base.mana_sustain),
    mana_sustain_basis: num(d.mana?.sustain) != null ? 'scenario' : playerChanged ? 'unknown_player_changed_by_scenario' : 'baseline' };
}

// Pass/fail/unknown per requested criterion. A minimum of the other DPS kind is not applicable to the scenario.
export function judgeScenario(m, request, kind) {
  const req = structuredClone(request), notApplicable = [];
  // Mandatory/stress rows substitute their own enemy. Verify the requested preset on the prototype.
  delete req.target_scenario;
  const other = kind === 'boss' ? 'rare_dps' : 'boss_dps';
  if (req.minimum_requirements?.[other] != null) { notApplicable.push('minimum_' + other); delete req.minimum_requirements[other]; }
  const codes = requestCriteria(req);
  const failures = B.hardFilters(m, req);
  const criteria = codes.map(code => { const f = failures.find(x => x.code === code); return { code, status: f ? f.status ?? 'fail' : 'pass', detail: f?.detail ?? null }; });
  const hard = failures.filter(f => !codes.includes(f.code)).map(f => ({ ...f, status: f.status ?? 'fail' }));
  const status = criteria.some(c => c.status === 'fail') || hard.some(h => h.status === 'fail') ? 'fail'
    : criteria.some(c => c.status === 'unknown') || hard.some(h => h.status === 'unknown') ? 'unknown' : codes.length ? 'pass' : 'no_request_criteria';
  return { status, criteria, hard_failures: hard, not_applicable: notApplicable };
}

const worst = list => (list.includes('fail') ? 'fail' : list.includes('unknown') ? 'unknown' : list.includes('pass') ? 'pass' : 'not_checked');

function scenarioRow(id, spec, row, extra) {
  return { id, spec, label: row.label, calculation_id: row.calculation_id ?? null, ...extra,
    engine_warnings: row.engine_warnings ?? [], unparsed_custom_mods: row.unparsed_custom_mods ?? [], not_modelled: row.not_modelled ?? [],
    build_checks: (row.build_checks ?? []).filter(c => c.status !== 'ok'), assumptions: row.assumptions ?? [] };
}

// ---- Flask uptime. PoB 2.68.1 computes uptime only in the item tooltip (ItemsTab): from passive charge generation
// alone, so a value below 100% is a lower bound (kill/crit/hit charges are outside PoB) and 0% with no generation is
// not a measured 0. Mageblood flasks are applied by PoB regardless of the slot toggle (constant).
export function parseFlaskUptimeLine(line) {
  const t = String(line ?? '').trim();
  let m = /^Flask uptime:\s*(\d+(?:\.\d+)?)%\s*average,\s*(\d+(?:\.\d+)?)%\s*minimum/i.exec(t);
  if (m) return { uptime_avg_pct: Number(m[1]), uptime_min_pct: Number(m[2]), uptime_full: false };
  m = /^Flask uptime:\s*100%\s*$/i.exec(t);
  return m ? { uptime_avg_pct: 100, uptime_min_pct: 100, uptime_full: true } : null;
}
// Worker row (pob-worker flask_report) -> the row flaskUptime reads.
export function flaskRowFromReport(r) {
  const parsed = r.uptime_line ? parseFlaskUptimeLine(r.uptime_line) : null;
  const gen = /Charges generated:\s*([\d.]+)/i.exec(r.charges_generated_line ?? '');
  return { slot: r.slot, name: r.name ?? null, base: r.base ?? null, rarity: r.rarity ?? null, kind: r.kind ?? null, slot_active: !!r.slot_active, env_active: !!r.env_active,
    constant: r.constant ?? null, tooltip: parsed ? { ...parsed, charges_generated_per_s: gen ? Number(gen[1]) : 0 } : null, unsupported_lines: r.unsupported_lines ?? [], tooltip_lines: r.tooltip_lines ?? [] };
}
const pct = v => Math.round(v * 100) / 10000;
export function flaskUptime(row) {
  const out = { slot: row.slot, name: row.name ?? null, kind: row.kind ?? null, uptime: null, lower_bound: null, generation_average: null, status: 'unknown', source: null, reasons: [],
    automation: (row.unsupported_lines ?? []).filter(l => /^Used when/i.test(l)).map(line => ({ line, modelled: false })), slot_active: !!row.slot_active, env_active: !!row.env_active };
  if (!row.slot_active && !row.env_active) return { ...out, status: 'inactive_in_xml', reasons: ['flask_inactive_in_xml'] };
  if (row.constant === 'mageblood' && row.env_active !== false) return { ...out, uptime: 1, status: 'constant', source: 'pob_env_mageblood' };
  const t = row.tooltip;
  if (!t || !Number.isFinite(t.uptime_min_pct)) return { ...out, reasons: ['pob_reports_no_uptime'] };
  out.source = 'pob_item_tooltip';
  if (t.uptime_full || t.uptime_min_pct >= 100) return { ...out, uptime: 1, lower_bound: 1, generation_average: 1, status: 'full_from_generation' };
  out.lower_bound = pct(t.uptime_min_pct); out.generation_average = Number.isFinite(t.uptime_avg_pct) ? pct(t.uptime_avg_pct) : null;
  out.reasons.push('charges_from_kills_crits_hits_not_modelled');
  return { ...out, status: t.uptime_min_pct > 0 ? 'lower_bound' : 'unknown' };
}
// Active in the baseline (slot toggle or Mageblood) but without established uptime.
const uncertain = f => (f.slot_active || f.env_active) && f.status !== 'inactive_in_xml' && f.uptime !== 1;
export function partialFlaskChanges(flasks, slotTexts) {
  return { replace_items: flasks.filter(f => uncertain(f) && f.slot_active && slotTexts.get(f.slot)).map(f => ({ slot: f.slot, text: slotTexts.get(f.slot), active: false })) };
}
// Time average of DPS when one flask is on for a share u of the fight: u*full + (1-u)*partial, u in [lower_bound, 1].
// Exact only if that flask is the sole difference; TTK and EHP are not linear in u and are not approximated.
export function partialUptimeApprox({ fullDps, partialDps, flasks }) {
  const list = flasks.filter(uncertain), basis = 'approximation';
  if (list.length !== 1) return { basis, average_dps_range: null, reason: list.length ? 'several_uncertain_flasks' : 'no_uncertain_flasks' };
  if (num(fullDps) == null || num(partialDps) == null) return { basis, average_dps_range: null, reason: 'dps_unknown' };
  const lb = list[0].lower_bound;
  if (lb == null) return { basis, average_dps_range: null, reason: 'no_lower_bound' };
  const at = u => Math.round((partialDps + u * (fullDps - partialDps)) * 100) / 100;
  const ends = [at(lb), at(1)].sort((a, b) => a - b);
  return { basis, average_dps_range: ends, flask: list[0].slot, uptime_range: [lb, 1], note: 'time average of PoB DPS with the flask on/off; uptime from PoB lower bound to 100%' };
}

// Planned scenarios in priority order. cost = logical calculation reservations (analysis-engine dedupes per batch).
export function planScenarios({ request, mapMods = DEFAULT_MAP_MODS, bossTiers = DEFAULT_BOSS_TIERS, unbuffed = true, burst = true, noFlasks = true, partialFlasks = true }) {
  const tier = request.map_tier, list = [], omitted = [];
  for (const b of bossTiers) {
    if (!['map_boss', 'pinnacle', 'uber'].includes(b)) { omitted.push({ id: 'boss:' + b, reason: 'unknown_boss_tier' }); continue; }
    list.push({ id: `boss:${b}`, kind: 'boss', scenario: 'sustained', spec: b === 'map_boss' ? { enemy: 'map_boss', tier, mods: [] } : { enemy: b, mods: [] }, cost: 1, playerChanged: false });
  }
  list.push({ id: 'rare', kind: 'rare', scenario: 'sustained', spec: { enemy: 'rare', tier, mods: [] }, cost: 1, playerChanged: false });
  // Flasks without established uptime (PoB tooltip lower bound or unknown) switched off; established ones stay on.
  if (partialFlasks) list.push({ id: 'boss:map_boss:partial_flasks', kind: 'boss', scenario: 'sustained', spec: { enemy: 'map_boss', tier, mods: [] }, cost: 1, playerChanged: true, flasksPartial: true },
    { id: 'rare:partial_flasks', kind: 'rare', scenario: 'sustained', spec: { enemy: 'rare', tier, mods: [] }, cost: 1, playerChanged: true, flasksPartial: true });
  if (unbuffed) list.push({ id: 'boss:map_boss:unbuffed', kind: 'boss', scenario: 'unbuffed', spec: { enemy: 'map_boss', tier, mods: [] }, cost: 1, playerChanged: true });
  // Imported peak configuration (PoB burst) and the sustained boss fight with every flask slot inactive.
  if (burst) list.push({ id: 'boss:map_boss:burst', kind: 'boss', scenario: 'burst', spec: { enemy: 'map_boss', tier, mods: [] }, cost: 1, playerChanged: true });
  if (noFlasks) list.push({ id: 'boss:map_boss:no_flasks', kind: 'boss', scenario: 'sustained', spec: { enemy: 'map_boss', tier, mods: [] }, cost: 1, playerChanged: true, flasksOff: true });

  const db = loadEnemyDb(), band = bandOfTier(tier);
  for (const id of mapMods) {
    const mod = db.map_mods[id];
    if (!mod) { omitted.push({ id: 'map_mod:' + id, reason: 'unknown_map_mod' }); continue; }
    if (!mod.tiers[band]) { omitted.push({ id: 'map_mod:' + id, reason: `map_mod_not_in_band_${band}` }); continue; }
    // Mods that only affect the map boss are compared against the map boss (as analyzeMapModSweep does).
    const bossOnly = mod.tiers[band].stats?.length > 0 && mod.tiers[band].stats.every(s => s.id.startsWith('map_boss_'));
    list.push({ id: 'map_mod:' + id, kind: bossOnly ? 'boss' : 'rare', scenario: 'sustained', spec: { enemy: bossOnly ? 'map_boss' : 'rare', tier, mods: [id] }, cost: 2, playerChanged: true, method: mod.tiers[band].engine?.method ?? null });
  }
  return { scenarios: list, omitted };
}

export function robustnessReport({ xml, request, out = null, budgetCalcs = 40, mapMods = DEFAULT_MAP_MODS, bossTiers = DEFAULT_BOSS_TIERS, unbuffed = true, progression = true,
  concurrency = defaultConcurrency, stopFile = null, wallTimeMs = null, gems = null, mandatoryScenarios = DEFAULT_MANDATORY_SCENARIOS, burst = true, noFlasks = true, partialFlasks = true } = {}) {
  let mandatoryResolved = mandatoryScenarios;
  const isMandatory = id => mandatoryResolved === 'all' || mandatoryResolved.includes(id);
  if (!xml || !fs.existsSync(xml)) throw Error('robustness: --xml file not found');
  if (!Number.isInteger(budgetCalcs) || budgetCalcs < 3) throw Error('robustness: budget-calcs must be an integer >= 3 (baseline, export replay, one scenario)');
  const req = B.validateRequest(structuredClone(request));
  B.assertSupportedCriteria(req);
  const file = path.resolve(xml), text = fs.readFileSync(file, 'utf8');
  const control = calculationControl({ limit: budgetCalcs, stopFile, wallTimeMs });
  const left = () => budgetCalcs - control.used;
  const plan = planScenarios({ request: req, mapMods, bossTiers, unbuffed, burst, noFlasks, partialFlasks });
  // Flask slots switched off with their own item text (PoB requires the text with the active flag).
  const flaskTexts = () => new Map([...readBuild(file).slots].filter(([slot, t]) => /^Flask \d$/.test(slot) && t));
  const flaskOff = () => ({ replace_items: [...flaskTexts()].map(([slot, text]) => ({ slot, text, active: false })) });
  const omitted = [...plan.omitted], scenarios = [], errors = [];
  const report = { schema: ROBUSTNESS_SCHEMA, game: 'poe1', patch: '3.30', xml: rel(file), xml_sha256:createHash('sha256').update(fs.readFileSync(file)).digest('hex'), status: 'running', stop_reason: null,
    request: { map_tier: req.map_tier, level: req.level, criteria: requestCriteria(req), mandatory_scenarios: mandatoryScenarios }, budget: { limit: budgetCalcs, used: 0 } };
  let haltReason = null;
  const onHalt = e => { if (!e?.stopped) throw e; haltReason = control.reason ?? e.message; };

  withCalculationControl(control, () => {
    // 1. Baseline: reopen the XML in the pinned PoB, replay the export, read warnings/unparsed/applied supports.
    let final = null, groups = [], gem = null, export_ = null, mechanics = null, flaskReport = null, flaskReportError = null;
    try {
      // flask_report: PoB item tooltip per flask (read-only; the export replay below runs without it and must match).
      final = runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: { flask_report: true } });
      flaskReport = final.flask_report ?? null; flaskReportError = final.flask_report_error ?? null;
      const exported = verifyStateExport({ state: calculatedState({ xml: text, run: final, scenario: 'sustained' }), expectedRun: final, scenario: 'sustained' });
      // valid = replay matches AND the state contract passes (points, requirements, sockets...); both parts are reported.
      export_ = { valid: exported.valid, replay_match: exported.differences.length === 0, key: exported.state.key, differences: exported.differences, failures: exported.state.validation?.failures ?? [] };
      final = exported.run;
    } catch (e) { onHalt(e); }
    if (!final) { report.baseline = null; for (const s of plan.scenarios) omitted.push({ id: s.id, reason: haltReason }); omitted.push({ id: 'progression', reason: haltReason }); return; }
    const g = gems ?? loadGems();
    const build = readBuild(file);
    groups = typedGroups(build.groups, g);
    const actives = new Map([...g.values()].filter(y => !y.is_support).map(y => [y.name, y]));
    const main = build.groups[build.main_socket_group - 1]?.gems.find(x => x.enabled && actives.has(x.name)) ?? null;
    gem = main ? actives.get(main.name) : null;
    try { mechanics = validatePrototype({ ...specFromInspect(inspectBuild(fs.readFileSync(file)), final), ...(treeSpecFields(fs.readFileSync(file, 'utf8')) ?? {}) }); mechanics = { valid: mechanics.valid, counts: mechanics.counts, flagged: mechanics.checks.filter(c => ['fail', 'warn'].includes(c.status)) }; }
    catch (e) { mechanics = { error: String(e.message ?? e).slice(0, 300) }; }
    report.baseline = { calculation_id: final.calculation_id ?? null, engine:final.engine??null, contract:final.calculation_contract_sha256??null, scenario:final.scenario??null, config:final.config??null, main_skill: main?.name ?? null, main_gem_known: !!gem, export: export_, mechanics,
      engine_warnings: final.engine_warnings ?? [], unparsed_item_modifiers: final.unparsed_item_modifiers ?? [], unparsed_custom_mods: final.unparsed_custom_mods ?? [],
      applied_supports: final.applied_supports ?? null, allocated_points: final.allocated_points ?? null, skill_disabled_reason: final.skill_disabled_reason ?? null,
      flasks: Array.isArray(flaskReport) ? flaskReport.map(r => flaskUptime(flaskRowFromReport(r))) : null, ...(flaskReportError ? { flask_report_error: String(flaskReportError).slice(0, 300) } : {}) };
    const flasks = report.baseline.flasks;
    const partial = flasks ? partialFlaskChanges(flasks, flaskTexts()) : null;

    // 2. Scenarios: each runs only if its whole cost fits; a scenario that does not fit is omitted, cheaper ones still run.
    const rows = new Map();
    // Mandatory scenarios run first, then their clean twins (the fallback when a flask twin is omitted as equivalent,
    // and the baseline summary source), so a tight budget cuts stress scenarios before mandatory ones. Reported order
    // stays the plan order.
    const priority = s => (mandatoryScenarios === 'all' ? 0 : mandatoryScenarios.includes(s.id) ? 0 : mandatoryScenarios.some(id => id.replace(/:partial_flasks$/, '') === s.id) ? 1 : 2);
    for (const s of [...plan.scenarios].sort((a, b) => priority(a) - priority(b))) {
      if (haltReason) { omitted.push({ id: s.id, reason: haltReason }); continue; }
      // Flask scenarios that cannot differ from the baseline are omitted before the budget is checked.
      if ((s.flasksOff || s.flasksPartial) && !flaskOff().replace_items.length) { omitted.push({ id: s.id, reason: 'no_flasks_in_build' }); continue; }
      if (s.flasksPartial && !partial) { omitted.push({ id: s.id, reason: 'flask_uptime_unavailable' }); continue; }
      // Every active flask has established uptime: the scenario would equal the baseline.
      if (s.flasksPartial && !partial.replace_items.length) { omitted.push({ id: s.id, reason: 'all_active_flasks_established_uptime' }); continue; }
      if (s.cost > left()) { omitted.push({ id: s.id, reason: 'calculation_limit', cost: s.cost, left: left() }); continue; }
      try { rows.set(s.id, analyzeEncounter({ file, scenario: s.scenario, spec: s.spec, concurrency, ...(s.flasksOff ? { base: flaskOff() } : s.flasksPartial ? { base: partial } : {}) })); }
      catch (e) { if (e?.stopped) { onHalt(e); omitted.push({ id: s.id, reason: haltReason }); } else errors.push({ id: s.id, error: String(e.message ?? e).slice(0, 500) }); }
    }
    mandatoryResolved = resolveMandatory(mandatoryScenarios, omitted);
    // Baseline summary uses the clean map boss and rare as design-generate does; missing ones stay null.
    // Unparsed lines of unique items are the item's own text (as design-generate reports them), not a kit choice.
    const slots = readBuild(file).slots, uniqueLines = (final.unparsed_item_modifiers ?? []).filter(u => /^Rarity: UNIQUE/m.test(slots.get(u.slot) ?? ''));
    const base = summarise(final, rows.get('boss:map_boss') ?? null, rows.get('rare') ?? null, gem ?? { types: [], minion_types: [] }, groups, { authorItems: uniqueLines.length ? uniqueLines : false });
    if (!gem) base.clear_score = null;
    report.baseline.metrics = base;
    for (const s of plan.scenarios) {
      const row = rows.get(s.id); if (!row) continue;
      const m = scenarioMetrics(base, row, s);
      const extra = { kind: s.kind, role: isMandatory(s.id) ? 'mandatory' : 'stress', pob_scenario: s.scenario, cost: s.cost, metrics: m, ...judgeScenario(m, req, s.kind) };
      if (s.id.startsWith('map_mod:')) Object.assign(extra, { method: s.method, ...sweepVerdict(row), vs_clean: row.vs_clean ?? null });
      // PoB keeps Mageblood flasks on whatever the slot toggle says; the no-flask scenario says so instead of hiding it.
      if (s.flasksOff && flasks) extra.flasks_still_active = flasks.filter(f => f.status === 'constant').map(f => f.slot);
      if (s.flasksPartial) {
        Object.assign(extra, { basis: 'guaranteed_flasks_only', flasks_off: partial.replace_items.map(i => i.slot), flasks_kept: flasks.filter(f => f.uptime === 1).map(f => f.slot),
          note: 'PoB numbers with only flasks of established uptime active (lower bound of the flask contribution); flasks_off have a PoB lower bound or unknown uptime',
          approximation: partialUptimeApprox({ fullDps: rows.get('boss:map_boss')?.damage?.best_dps ?? null, partialDps: m.boss_dps, flasks }) });
      }
      scenarios.push(scenarioRow(s.id, s.spec, row, extra));
    }

    // 3. Progression: only stages saved in the XML (analysis-progression detection); one stage = nothing to compare.
    if (!progression) omitted.push({ id: 'progression', reason: 'disabled' });
    else if (haltReason) omitted.push({ id: 'progression', reason: haltReason });
    else {
      try {
        const planned = analyzeProgression({ file, plan: true });
        if (planned.stages.length < 2) omitted.push({ id: 'progression', reason: 'single_stage', detail: `${planned.stages.length} stage(s) detected by ${planned.driver}; save leveling tree/item sets to check progression` });
        else if (planned.engine_runs_planned > left()) omitted.push({ id: 'progression', reason: 'calculation_limit', cost: planned.engine_runs_planned, left: left() });
        else {
          const p = analyzeProgression({ file, concurrency });
          report.progression = { driver: p.driver, summary: p.summary, regressions: p.regressions, errors: p.errors,
            stages: p.stages.map(s => ({ label: s.label, category: s.category, error: s.error ?? null, flags: s.flags })), note: 'Request criteria are endgame criteria and are not applied to stages; stage flags come from analysis-progression.' };
        }
      } catch (e) { if (e?.stopped) { onHalt(e); omitted.push({ id: 'progression', reason: haltReason }); } else errors.push({ id: 'progression', error: String(e.message ?? e).slice(0, 500) }); }
    }
  });

  const aggregate = list => Object.fromEntries(report.request.criteria.map(code => {
    const per = list.map(s => ({ id: s.id, status: s.criteria.find(c => c.code === code)?.status ?? 'not_applicable' })).filter(x => x.status !== 'not_applicable');
    return [code, { status: worst(per.map(x => x.status)), failed_in: per.filter(x => x.status === 'fail').map(x => x.id), unknown_in: per.filter(x => x.status === 'unknown').map(x => x.id) }];
  }));
  const mandatory = scenarios.filter(s => s.role === 'mandatory'), stress = scenarios.filter(s => s.role === 'stress');
  const criteria = aggregate(mandatory), stressCriteria = aggregate(stress);
  const scenarioStatuses = mandatory.map(s => s.status);
  // A mandatory scenario that was not calculated leaves its criteria unknown.
  const missingMandatory = mandatoryResolved === 'all' ? [] : mandatoryResolved.filter(id => !scenarios.some(s => s.id === id));
  // Why each missing mandatory scenario was not calculated: its omission (with cost/left), its error, or that the
  // options never planned it (e.g. --boss-tiers without map_boss, --no-partial-flasks).
  const missingDetail = missingMandatory.map(id => { const o = omitted.find(x => x.id === id), e = errors.find(x => x.id === id);
    return o ? { id, ...o } : e ? { id, reason: 'error', error: e.error } : { id, reason: 'not_planned' }; });
  report.budget.used = control.used;
  report.stop_reason = haltReason ?? (omitted.some(o => o.reason === 'calculation_limit') ? 'calculation_limit' : null);
  report.status = !report.baseline ? 'partial' : haltReason || omitted.some(o => o.reason === 'calculation_limit') || errors.length ? 'partial' : 'done';
  // A requested criterion that no calculated scenario covered is unknown for the whole report.
  const overallStatuses = [...scenarioStatuses.filter(s => s !== 'no_request_criteria'), ...Object.values(criteria).map(c => (c.status === 'not_checked' ? 'unknown' : c.status)), ...(missingMandatory.length ? ['unknown'] : [])];
  report.summary = { overall: report.baseline?.export?.valid === false ? 'fail' : worst(overallStatuses),
    export_valid: report.baseline?.export?.valid ?? null, criteria, missing_mandatory: missingMandatory, missing_mandatory_detail: missingDetail, mandatory_scenarios: mandatoryResolved,
    stress: { criteria: stressCriteria, failed: stress.filter(s => s.status === 'fail').map(s => s.id), unknown: stress.filter(s => s.status === 'unknown').map(s => s.id), note: 'Stress scenarios do not decide overall unless made mandatory' },
    scenarios: Object.fromEntries(scenarios.map(s => [s.id, s.status])),
    map_mods_to_avoid: scenarios.filter(s => s.verdict === 'avoid').map(s => s.id), map_mods_caution: scenarios.filter(s => s.verdict === 'caution').map(s => s.id) };
  // Endgame request coverage is separate from optional stress/progression coverage. A completed
  // mandatory failure stays a failure even when an unrelated progression sweep did not fit.
  // Certification continues to require the full report's original status === done.
  report.request_assessment={scope:'mandatory_endgame_only',status:report.baseline?.export?.valid===true&&!missingMandatory.length&&mandatory.length&&(mandatoryResolved!=='all'||report.status==='done')&&['pass','fail'].includes(report.summary.overall)?'done':'partial',overall:report.summary.overall,missing_mandatory:missingMandatory,missing_mandatory_detail:missingDetail};
  Object.assign(report, { scenarios, omitted, errors, not_checked: NOT_CHECKED, disclaimer });
  if (out) { fs.mkdirSync(out, { recursive: true }); atomicJson(path.join(out, 'report.json'), report); report.report = rel(path.join(out, 'report.json')); }
  return report;
}

export const robustnessHelp = {
  usage: 'design robustness --xml <file> --request <request.json> [--out <dir>] [--budget-calcs N] [--map-mods a,b|none] [--boss-tiers map_boss,pinnacle,uber] [--no-unbuffed] [--no-burst] [--no-flask-check] [--no-partial-flasks] [--no-progression] [--mandatory-scenarios boss:map_boss,rare|all] [--stop-file <path>] [--wall-time-ms N]',
  note: 'Bounded check of a finished design XML: baseline reopen + export replay, boss tiers, rare, unbuffed boss, imported burst, boss without flasks, boss with only flasks of established uptime (PoB tooltip; lower bound or unknown uptime switched off), common dangerous map mods, saved progression stages. Request minimums decide overall only on mandatory scenarios (default: map boss and rare of request.map_tier, as generate); others are reported as stress. Partial report on limit; unknown never passes.'
};

export function robustnessCommand(args) {
  const { options } = flags(args, ['xml', 'request', 'out', 'budget-calcs', 'map-mods', 'boss-tiers', 'stop-file', 'wall-time-ms', 'concurrency', 'mandatory-scenarios'], ['no-unbuffed', 'no-progression', 'no-burst', 'no-flask-check', 'no-partial-flasks', 'help']);
  if (options.help) return robustnessHelp;
  if (!options.xml || !options.request) throw Error('Usage: ' + robustnessHelp.usage);
  const list = v => (v == null ? undefined : v === 'none' ? [] : String(v).split(',').map(s => s.trim()).filter(Boolean));
  const int = (v, name) => { if (v == null) return undefined; const n = Number(v); if (!Number.isInteger(n) || n < 0) throw Error(`--${name} must be a non-negative integer`); return n; };
  const r = robustnessReport({ xml: path.resolve(options.xml), request: readJson(path.resolve(options.request)), out: options.out ? path.resolve(options.out) : null,
    budgetCalcs: int(options['budget-calcs'], 'budget-calcs') ?? 40, mapMods: list(options['map-mods']), bossTiers: list(options['boss-tiers']),
    unbuffed: !options['no-unbuffed'], burst: !options['no-burst'], noFlasks: !options['no-flask-check'], partialFlasks: !options['no-partial-flasks'], mandatoryScenarios: options['mandatory-scenarios'] === 'all' ? 'all' : list(options['mandatory-scenarios']) ?? DEFAULT_MANDATORY_SCENARIOS, progression: !options['no-progression'], stopFile: options['stop-file'] ? path.resolve(options['stop-file']) : null,
    wallTimeMs: int(options['wall-time-ms'], 'wall-time-ms') ?? null, concurrency: int(options.concurrency, 'concurrency') ?? defaultConcurrency });
  // Brief view: the report file holds everything.
  return { status: r.status, stop_reason: r.stop_reason, budget: r.budget, summary: r.summary, omitted: r.omitted, errors: r.errors, report: r.report ?? null };
}
