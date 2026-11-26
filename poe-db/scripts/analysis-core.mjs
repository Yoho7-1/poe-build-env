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

// One resource model for every caller (metrics, foundation, filters). Per resource: recovery the PoB run states per second
// (regeneration, leech, on-hit; leech and on-hit are PoB single-target rates of the main skill) minus the cost per second of
// the main skill. Costs already include PoB cost reductions/efficiency.
// Use rate: PoB prices continuous use at the maximum rate (cast/attack speed, trap/mine throwing, totem placement spam).
// Players typically use a skill about 1-2 times per second (user statement 26.11.2026, explicitly approximate), so the
// decision basis is min(PoB use rate, assumed rate; default 2/s, the cautious end); the continuous PoB value stays as net_continuous.
// Recoup (needs damage taken) and on-kill (needs kills) are listed as uncounted, never added. Several enemies hit in maps raise
// leech/on-hit up to the leech cap (leech_cap_per_s): not modelled.
export const DEFAULT_USE_RATE = 2;
export function pobUseRate(o) {
  const v = [num(o.TotemPlacementSpeed), num(o.TrapThrowingSpeed), num(o.MineLayingSpeed)].find(x => x > 0);
  if (v) return v;
  const speed = num(o.Speed), repeats = num(o.Repeats) ?? 1;
  return speed > 0 ? speed / Math.max(1, repeats) : null;
}
export function resourceModel(o, { useRate = DEFAULT_USE_RATE } = {}) {
  if (!o) return null;
  const pob = pobUseRate(o), continuous = useRate === 'continuous' || useRate == null;
  const scale = continuous || !(pob > 0) ? 1 : Math.min(1, useRate / pob);
  const one = (cost, regen, leech, onHit, cap, recoup, onKill) => {
    const c = num(cost), r = num(regen) ?? 0, l = num(leech) ?? 0, h = num(onHit) ?? 0, rec = r + l + h;
    return { cost_per_s: c == null ? null : c * scale, cost_per_s_continuous: c, recovery: { regen: r, leech: l, on_hit: h },
      net: c == null ? null : rec - c * scale, net_continuous: c == null ? null : rec - c,
      leech_cap_per_s: num(cap), uncounted: [...((num(recoup) ?? 0) > 0 ? ['recoup'] : []), ...((num(onKill) ?? 0) > 0 ? ['on_kill'] : [])] };
  };
  return { basis: 'single_target', use_rate: { assumed: continuous ? 'continuous' : useRate, pob: pob ?? null, scale, source: continuous ? 'pob_continuous' : 'assumed_typical_use_rate' },
    mana: one(o.ManaPerSecondCost, num(o.ManaRegenRecovery) ?? num(o.ManaRegen), o.ManaLeechGainRate, o.ManaOnHitRate, o.MaxManaLeechRate, o.ManaRecoup, o.ManaOnKill),
    life: one(o.LifePerSecondCost, o.LifeRegenRecovery, o.LifeLeechGainRate, o.LifeOnHitRate, o.MaxLifeLeechRate, o.LifeRecoup, o.LifeOnKill),
    es: one(o.ESPerSecondCost, o.EnergyShieldRegenRecovery, o.EnergyShieldLeechGainRate, o.EnergyShieldOnHitRate, o.MaxEnergyShieldLeechRate, o.EnergyShieldRecoup, o.EnergyShieldOnKill) };
}

export const metrics = {
  dps: { label: 'Effective DPS of the selected main skill (CombinedDPS, or hit + TotalDotDPS when PoB leaves the DoT out)', read: o => effectiveDps(o).value },
  fulldps: { label: 'FullDPS (only skills included in FullDPS)', read: o => num(o.FullDPS) },
  ehp: { label: 'TotalEHP under the configured enemy', read: o => num(o.TotalEHP) },
  maxhit: { label: 'Smallest typed maximum hit taken', read: o => { const v = maxHitStats.map(k => num(o[k])).filter(v => v != null); return v.length === maxHitStats.length ? Math.min(...v) : null; } },
  life: { label: 'Maximum life', read: o => num(o.Life) },
  es: { label: 'Maximum energy shield', read: o => num(o.EnergyShield) },
  mana_sustain: { label: 'Mana recovery (regen + leech + on hit, single target) minus mana cost per second at min(PoB use rate, 2/s); positive = sustained', read: o => {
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
  return sha256(canonicalJson({ v: 2, kind, contract, change }));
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
