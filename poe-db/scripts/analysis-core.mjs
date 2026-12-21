// Shared analysis primitives: metrics, one calculation contract per batch, deterministic cache keys.
// No engine calls here; the runner is injected so logic stays testable.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { dbRoot, readJson, atomicJson } from './workspace.mjs';

export const maxHitStats = ['PhysicalMaximumHitTaken', 'FireMaximumHitTaken', 'ColdMaximumHitTaken', 'LightningMaximumHitTaken', 'ChaosMaximumHitTaken'];
const num = v => typeof v === 'number' && Number.isFinite(v) ? v : null;

// Effective main-skill DPS. PoB adds TotalDotDPS (DoT, ignite, poison, bleed, decay) to CombinedDPS except for
// skills shown as average damage per use (skillData.showAverage, e.g. Essence Drain): there CombinedDPS is only the
// hit and the debuff DoT is left out. Detected as TotalDotDPS > CombinedDPS (otherwise Combined >= TotalDotDPS).
// Then hit rate (TotalDPS, or AverageDamage x Speed) + TotalDotDPS is used; cull/reservation multipliers are not applied.
export function effectiveDps(o) {
  if (!o) return { value: null, basis: null };
  const combined = num(o.CombinedDPS), dot = num(o.TotalDotDPS) ?? num(o.TotalDot) ?? 0;
  if (dot > 0 && (combined ?? 0) + 1e-6 < dot) {
    const total = num(o.TotalDPS), avg = num(o.AverageDamage), speed = num(o.Speed);
    const hit = total > 0 ? total : avg > 0 && speed > 0 ? avg * speed : 0;
    return { value: hit + dot, basis: 'TotalDotDPS+hit', hit_dps: hit, dot_dps: dot, combined_dps: combined,
      note: 'PoB CombinedDPS excludes DoT for average-damage skills; effective = hit per second + TotalDotDPS (no cull/reservation multiplier)' };
  }
  return { value: combined, basis: 'CombinedDPS', hit_dps: null, dot_dps: dot || null, combined_dps: combined };
}

// Support experiments change one selected action. FullDPS can belong entirely to retained groups.
// Explicit minion selection wins even when an unrelated player/group has nonzero damage.
export function selectedDamage(run) {
  if (!run || run.error) return { value: null, basis: null, scope: 'unknown' };
  const minion = run.main_skill?.minion === true;
  return { ...effectiveDps(minion ? run.minion_output : run.output), scope: minion ? 'selected_minion' : 'selected_player' };
}

// One resource model for every caller (metrics, foundation, filters). Per resource: recovery the PoB run states per second
// (regeneration, leech, on-hit; leech and on-hit are PoB single-target rates of the main skill) minus the cost per second of
// the main skill. Costs already include PoB cost reductions/efficiency.
// Use rate: PoB prices continuous use at the maximum rate (cast/attack speed, trap/mine throwing, totem placement spam).
// Default is the PoB continuous scenario. A caller may explicitly explore a lower action rate;
// that assumption is not evidence for channel ticks, triggers, or upkeep of persistent entities.
// Recoup (needs damage taken) and on-kill (needs kills) are listed as uncounted, never added. Several enemies hit in maps raise
// leech/on-hit up to the leech cap (leech_cap_per_s): not modelled.
export const DEFAULT_USE_RATE = Infinity;
// Totems: PoB charges continuous placement, while its damage counts the totems that already stand (limit and duration
// are separate outputs). Two placements per second replace a whole set every 1-3 seconds - far above the upkeep of
// totems that last 8 seconds or more - so this rate is a conservative cost, and it costs no damage.
export const TOTEM_USE_RATE = 2;
export function pobUseRate(o) {
  const v = [num(o.TotemPlacementSpeed), num(o.TrapThrowingSpeed), num(o.MineLayingSpeed)].find(x => x > 0);
  if (v) return v;
  const speed = num(o.Speed), repeats = num(o.Repeats) ?? 1;
  return speed > 0 ? speed / Math.max(1, repeats) : null;
}
// Interpretation stays separate from numeric continuous stress. No inferred upkeep rate.
export function resourceAssessment(model, { action = null, upkeep = null } = {}) {
  if (!model) return null;
  const evidenced = upkeep?.verified === true && typeof upkeep?.evidence === 'string' && upkeep.evidence.trim().length > 0;
  const rate = evidenced && Number.isFinite(upkeep.paid_events_per_second) && upkeep.paid_events_per_second >= 0 ? upkeep.paid_events_per_second : null;
  return { action, scope: 'selected_main_action_only', utility_costs: 'not_modelled',
    continuous: Object.fromEntries(['mana','life','es'].filter(k=>model[k]).map(k=>[k,{ net: model[k].net_continuous, affordable: model[k].payment?.affordable ?? null }])),
    upkeep: { status: rate == null ? 'unknown' : 'evidenced_rate_requires_recalculation', paid_events_per_second: rate,
      evidence: rate == null ? null : upkeep.evidence },
    rate_boundary: resourceRateBoundary(model), gameplay_sustain: 'unknown',
    observation_required: 'Identify paid events, repeats/triggers/upstream actions, refresh/replacement frequency and recovery uptime; continuous deficit alone does not prove gameplay failure.' };
}
// Diagnostic fluid bound from PoB's paid-event rate and continuous cost. This is
// not a gameplay cadence or a recalculation: damage-dependent recovery is excluded,
// discrete payment/ramp and auxiliary actions still need evidence.
export function resourceRateBoundary(model) {
  const rate = num(model?.use_rate?.pob);
  const resources = Object.fromEntries(['mana','life','es'].map(k => {
    const r = model?.[k], cost = num(r?.cost_per_s_continuous), regen = num(r?.recovery?.regen);
    const event = rate > 0 && cost != null ? cost / rate : null;
    const known = r?.regen_known !== false;
    const limit = event > 0 && regen != null && known ? Math.max(0,regen) / event : null;
    return [k,{status:cost===0?'no_continuous_cost':limit==null?'unknown':'conditional_bound',
      cost_per_paid_event:event,regen_only_events_per_second:limit,
      event_affordable:r?.payment?.affordable??null,
      excluded_recovery:['leech','on_hit','recoup','on_kill']}];
  }));
  const limits = Object.values(resources).filter(r=>r.status==='conditional_bound').map(r=>r.regen_only_events_per_second);
  const unknown = Object.values(resources).some(r=>r.status==='unknown');
  return {status:unknown?'partial':'conditional',basis:'approximation_from_pob_continuous_cost_and_paid_event_rate',
    paid_events_per_second:unknown||!limits.length?null:Math.min(rate,...limits),resources,
    assumptions:['same exact XML and configured regeneration uptime','linear cost per paid event','no utility or upstream costs','no shared EB/MoM pool or damage recovery claim'],
    gameplay_sustain:'unknown'};
}
export function resourceModel(o, { useRate = num(o?.TotemPlacementSpeed) > 0 ? TOTEM_USE_RATE : DEFAULT_USE_RATE } = {}) {
  if (!o) return null;
  const pob = pobUseRate(o), totem = num(o.TotemPlacementSpeed) > 0, continuous = useRate === 'continuous' || useRate == null || useRate === Infinity;
  const scale = continuous || !(pob > 0) ? 1 : Math.min(1, useRate / pob);
  const one = (cost, regen, leech, onHit, cap, recoup, onKill, eventCost, pool) => {
    // Pinned CalcOffence.lua: *LeechGainRate already includes *OnHitRate.
    // A missing aggregate permits the separate on-hit field; an explicit zero is authoritative.
    const c = num(cost), r = num(regen) ?? 0, h = num(onHit) ?? 0;
    const gain = num(leech) ?? h, l = Math.max(0, gain - h), rec = r + gain;
    const payment = num(eventCost), available = num(pool), net = c == null ? null : rec - c * scale;
    return { cost_per_s: c == null ? null : c * scale, cost_per_s_continuous: c, recovery: { regen: r, leech: l, on_hit: h },
      payment: { event_cost: payment, available_pool: available, affordable: payment == null || available == null ? null : available >= payment },
      // Fluid estimate only: assumes immediate steady recovery, ignores discrete timing and recovery ramp.
      depletion_seconds_approx: available != null && net < 0 ? available / -net : null,
      net: c == null ? null : rec - c * scale, net_continuous: c == null ? null : rec - c,
      leech_cap_per_s: num(cap), uncounted: [...((num(recoup) ?? 0) > 0 ? ['recoup'] : []), ...((num(onKill) ?? 0) > 0 ? ['on_kill'] : [])] };
  };
  // Build degeneration (Blood Rage, RF) is paid from regeneration; with Mind Over Matter PoB takes part of it from mana.
  // PoB Net*Regen already subtracts it, so it is the regeneration that can pay skill costs (the delivery gate in
  // design-state.mjs counts the same; 16.12.2026: Blood Rage + MoM read +68/s here and -38/s there).
  const degen = num(o.TotalBuildDegen) > 0, regenOf = (net, gross) => degen && num(net) != null ? num(net) : gross;
  return { basis: 'single_target', use_rate: { assumed: continuous ? 'continuous' : useRate, pob: pob ?? null, scale, source: continuous ? 'pob_continuous' : totem && useRate === TOTEM_USE_RATE ? 'totem_replacement_rate' : 'assumed_typical_use_rate' },
    mana: {...one(o.ManaPerSecondCost, regenOf(o.NetManaRegen, num(o.ManaRegenRecovery) ?? num(o.ManaRegen)), o.ManaLeechGainRate, o.ManaOnHitRate, o.MaxManaLeechRate, o.ManaRecoup, o.ManaOnKill, o.ManaCost, num(o.ManaCostPayablePool) ?? o.ManaUnreserved),regen_known:num(o.ManaRegenRecovery) != null || num(o.ManaRegen) != null},
    life: {...one(o.LifePerSecondCost, regenOf(o.NetLifeRegen, o.LifeRegenRecovery), o.LifeLeechGainRate, o.LifeOnHitRate, o.MaxLifeLeechRate, o.LifeRecoup, o.LifeOnKill, o.LifeCost, o.LifeUnreserved),regen_known:num(o.LifeRegenRecovery)!=null},
    // EB costs are exported as ESPerSecondCost while ESCost can remain zero in the pinned engine.
    es: {...one(o.ESPerSecondCost, regenOf(o.NetEnergyShieldRegen, o.EnergyShieldRegenRecovery), o.EnergyShieldLeechGainRate, o.EnergyShieldOnHitRate, o.MaxEnergyShieldLeechRate, o.EnergyShieldRecoup, o.EnergyShieldOnKill, o.ESCost>0?o.ESCost:o.ESPerSecondCost>0&&pob>0?o.ESPerSecondCost/pob:o.ESCost, o.EnergyShield),regen_known:num(o.EnergyShieldRegenRecovery)!=null} };
}

export const metrics = {
  dps: { label: 'Effective DPS of the selected main skill (CombinedDPS, or hit + TotalDotDPS when PoB leaves the DoT out)', read: o => effectiveDps(o).value },
  fulldps: { label: 'FullDPS (only skills included in FullDPS)', read: o => num(o.FullDPS) },
  ehp: { label: 'TotalEHP under the configured enemy', read: o => num(o.TotalEHP) },
  maxhit: { label: 'Smallest typed maximum hit taken', read: o => { const v = maxHitStats.map(k => num(o[k])).filter(v => v != null); return v.length === maxHitStats.length ? Math.min(...v) : null; } },
  life: { label: 'Maximum life', read: o => num(o.Life) },
  es: { label: 'Maximum energy shield', read: o => num(o.EnergyShield) },
  mana_sustain: { label: 'Mana recovery minus selected main skill continuous PoB cost (totems: 2 placements/s), single target; conditional on configured uptime', read: o => {
    if (num(o.ManaRegenRecovery) == null && num(o.ManaRegen) == null) return null;
    return resourceModel(o).mana.net; } },
  life_cost_sustain: { label: 'Life recovery (regen + leech + on hit, single target) minus life cost of skills per second; null without a life cost', read: o => {
    const m = resourceModel(o).life; return m.cost_per_s > 0 ? m.net : null; } }
};

export function readMetric(result, metric, scope = 'player') {
  const definition = metrics[metric];
  if (!definition) throw new Error(`Unknown metric: ${metric}; use ${Object.keys(metrics).join('/')}`);
  const output = scope === 'minion' ? result.minion_output : result.output;
  if (!output) return null;
  return definition.read(output);
}

export function delta(before, after) {
  if (before == null || after == null) return { before, after, abs: null, pct: null };
  // Percent change is defined only for a positive baseline; signed metrics (mana_sustain) use the absolute delta.
  return { before, after, abs: after - before, pct: before > 0 ? (after / before - 1) * 100 : null };
}

// Stable JSON for hashing: object keys sorted recursively, arrays kept in order.
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().filter(k => value[k] !== undefined).map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}
export const sha256 = text => createHash('sha256').update(text).digest('hex');

export function contractOf(result) {
  return { input_sha256: result.input_sha256 ?? null, calculation_contract_sha256: result.calculation_contract_sha256 ?? null,
    engine_commit: result.engine?.commit ?? null, scenario: result.scenario ?? null };
}
export function assertOneContract(baseline, results) {
  const want = contractOf(baseline);
  if (!want.calculation_contract_sha256) throw new Error('Baseline has no calculation contract; recompute it');
  for (const r of results) {
    const got = contractOf(r);
    for (const key of Object.keys(want)) if (got[key] !== want[key]) throw new Error(`Result ${r.calculation_id ?? '?'} differs in ${key}; one batch requires one baseline and calculation contract`);
  }
  return want;
}

export function analysisKey({ contract, kind, change }) {
  if (!contract?.calculation_contract_sha256 || !contract?.input_sha256) throw new Error('Analysis key requires baseline input and calculation contract');
  return sha256(canonicalJson({ v: 3, kind, contract, change }));
}

export class AnalysisCache {
  constructor(directory = path.join(dbRoot, 'cache/analysis')) { this.directory = directory; this.hits = 0; this.misses = 0; }
  file(key) { if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('Invalid analysis cache key'); return path.join(this.directory, key.slice(0, 2), `${key}.json`); }
  get(key) { const f = this.file(key); if (fs.existsSync(f)) { this.hits++; return readJson(f); } this.misses++; return null; }
  set(key, value) { atomicJson(this.file(key), value); return value; }
  stats() { return { hits: this.hits, misses: this.misses, directory: this.directory }; }
}

// Evaluate a list of candidate changes against one baseline with an injected runner(changes) -> calculation result.
// Every result must share the baseline contract; cached entries are reused only for the same contract and change.
export function evaluateCandidates({ baseline, candidates, runner, metricsWanted = ['dps', 'ehp', 'maxhit'], cache = null, kind = 'candidate', scope = 'player', onProgress = null, extract = null }) {
  const contract = assertOneContract(baseline, []);
  const base = Object.fromEntries(metricsWanted.map(m => [m, readMetric(baseline, m, scope)]));
  const rows = [];
  const started = Date.now();
  for (const [index, candidate] of candidates.entries()) {
    const key = analysisKey({ contract, kind, change: candidate.changes });
    let row = cache?.get(key);
    if (!row) {
      let result, error = null;
      try { result = runner(candidate.changes); assertOneContract(baseline, [result]); }
      catch (e) { error = e.message; }
      row = error ? { error } : {
        calculation_id: result.calculation_id,
        // All metrics are stored so a cached row serves any later --metric.
        values: Object.fromEntries(Object.keys(metrics).map(m => [m, readMetric(result, m, scope)])),
        engine_warnings: result.engine_warnings ?? [], unparsed_item_modifiers: result.unparsed_item_modifiers ?? [],
        skill_disabled_reason: result.skill_disabled_reason ?? null,
        extra: extract ? extract(result) : undefined
      };
      if (!error && cache) cache.set(key, row);
    }
    if (!row.error && metricsWanted.some(m => !(m in row.values))) throw new Error('Cached analysis row lacks a metric; clear cache/analysis');
    rows.push({ id: candidate.id, label: candidate.label, cost: candidate.cost ?? null, meta: candidate.meta,
      ...(row.error ? { error: row.error } : { calculation_id: row.calculation_id, deltas: Object.fromEntries(metricsWanted.map(m => [m, delta(base[m], row.values[m])])),
        engine_warnings: row.engine_warnings, unparsed_item_modifiers: row.unparsed_item_modifiers, skill_disabled_reason: row.skill_disabled_reason, extra: row.extra }) });
    onProgress?.(index + 1, candidates.length);
  }
  return { contract, baseline_values: base, dps_basis: metricsWanted.includes('dps') ? effectiveDps(scope === 'minion' ? baseline.minion_output : baseline.output).basis : undefined, rows, elapsed_ms: Date.now() - started, cache: cache?.stats() ?? null };
}

// Candidates whose analysis row is not cached yet (only these need engine runs).
export function cacheMisses({ baseline, candidates, cache, kind = 'candidate' }) {
  if (!cache) return candidates;
  const contract = contractOf(baseline);
  return candidates.filter(c => !fs.existsSync(cache.file(analysisKey({ contract, kind, change: c.changes }))));
}
