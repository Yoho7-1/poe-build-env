// S7 fair comparison contract: two search variants, identical logical PoB budget, frozen inputs,
// thresholds declared before the first evaluation. Program tests, validation and independent tasks
// are separate evidence tiers; only independent tasks can support an "improved" verdict.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { calculationControl, withCalculationControl } from './calculation-control.mjs';
import { atomicJson, readJson, flags } from './workspace.mjs';

const digest = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const EVIDENCE_TIERS = Object.freeze(['program_test', 'validation', 'independent']);
export const RESULT_CLASSES = Object.freeze(['improved', 'unchanged', 'regression', 'inconclusive']);
export const DEFAULT_THRESHOLDS = Object.freeze({
  metrics: ['boss_dps', 'ehp', 'weakest_max_hit'], // higher is better; all must be finite on both sides
  keep_ratio: 1,              // candidate metric below baseline*keep_ratio is a regression
  improvement_ratio: 1.01,    // at least one metric must reach baseline*improvement_ratio
  constraints: ['within_budget', 'resources_ok'], // true/false/null per side; null is unknown, never a pass
  min_independent_tasks: 4,
  min_improved_independent: 1,
  max_inconclusive_fraction: 0.25
});

function validTask(t) {
  if (!t?.id || typeof t.id !== 'string') throw Error('Every task needs a string id');
  if (!EVIDENCE_TIERS.includes(t.tier)) throw Error(`Task ${t.id}: tier must be one of ${EVIDENCE_TIERS.join('|')}`);
  if (t.request == null) throw Error(`Task ${t.id}: frozen request is required`);
}

// Freeze the protocol before running anything. Its hash binds tasks, budget, thresholds and inputs.
export function declareComparison({ name, budget, tasks, thresholds = {}, fingerprint, inputs = {}, baseline, candidate, trainingSignatures = [] }) {
  if (!Number.isInteger(budget) || budget < 1) throw Error('budget must be a positive integer');
  if (!fingerprint) throw Error('runtime fingerprint is required');
  if (!baseline?.id || !candidate?.id || baseline.id === candidate.id) throw Error('Two distinct side ids are required');
  if (!Array.isArray(tasks) || !tasks.length) throw Error('At least one task is required');
  tasks.forEach(validTask);
  if (new Set(tasks.map(t => t.id)).size !== tasks.length) throw Error('Duplicate task id');
  // Leakage: an independent task must not share a family signature with validation tasks or training.
  const sig = t => t.signature ?? null;
  const blocked = new Set([...trainingSignatures, ...tasks.filter(t => t.tier !== 'independent').map(sig).filter(Boolean)]);
  const leaked = tasks.filter(t => t.tier === 'independent' && sig(t) && blocked.has(sig(t))).map(t => t.id);
  if (leaked.length) throw Error('Independent tasks overlap validation/training families: ' + leaked.join(', '));
  const th = { ...DEFAULT_THRESHOLDS, ...thresholds };
  const frozenTasks = tasks.map(t => ({ id: t.id, tier: t.tier, signature: sig(t), request: t.request, request_sha256: digest(t.request) }));
  const body = { schema: 'poe-search-compare/1', name: name ?? null, budget_per_side: budget, thresholds: th, fingerprint,
    inputs: Object.fromEntries(Object.entries(inputs).sort()), sides: { baseline: { id: baseline.id, version: baseline.version ?? null }, candidate: { id: candidate.id, version: candidate.version ?? null } }, tasks: frozenTasks };
  return Object.freeze({ ...body, declared_at: new Date().toISOString(), protocol_sha256: digest(body) });
}

export function verifyProtocol(p) {
  const { declared_at, protocol_sha256, ...body } = p;
  if (digest(body) !== protocol_sha256) throw Error('Protocol changed after declaration');
  return true;
}

// Budget accounting for one side. Outer reservations (direct PoB calls in this scope) plus the
// side's own reported nested control. A side must report its limit; it must equal the protocol budget.
export function budgetCheck(protocol, side) {
  const reasons = [];
  const c = side.calculations ?? {};
  if (c.budget !== protocol.budget_per_side) reasons.push(`unequal_budget: side limit ${c.budget ?? 'unknown'} != ${protocol.budget_per_side}`);
  if (!Number.isFinite(c.used)) reasons.push('budget_not_metered');
  else if (c.used > protocol.budget_per_side) reasons.push(`budget_exceeded: ${c.used} > ${protocol.budget_per_side}`);
  return reasons;
}

const valid = s => s?.status === 'passed';
export function classifyPair(protocol, a, b) {
  const th = protocol.thresholds, reasons = [];
  const budget = [...budgetCheck(protocol, a).map(r => 'baseline ' + r), ...budgetCheck(protocol, b).map(r => 'candidate ' + r)];
  if (budget.length) return { status: 'inconclusive', reasons: budget, fair: false };
  if (a.error || b.error) return { status: 'inconclusive', reasons: [a.error && 'baseline error: ' + a.error, b.error && 'candidate error: ' + b.error].filter(Boolean), fair: true };
  if (valid(a) && !valid(b)) return { status: 'regression', reasons: ['baseline valid, candidate ' + (b.status ?? 'not_evaluated')], fair: true };
  if (!valid(a) && valid(b)) return { status: 'improved', reasons: ['new_valid_result'], fair: true };
  if (!valid(a) && !valid(b)) return { status: 'inconclusive', reasons: ['no valid result on either side'], fair: true };
  for (const k of th.constraints) {
    const x = a.constraints?.[k] ?? null, y = b.constraints?.[k] ?? null;
    if (x === true && y === false) reasons.push(`${k}: violated by candidate`);
    else if (x === true && y == null) return { status: 'inconclusive', reasons: [`${k}: unknown for candidate`], fair: true };
  }
  if (reasons.length) return { status: 'regression', reasons, fair: true };
  const missing = th.metrics.filter(k => !Number.isFinite(a.metrics?.[k]) || !Number.isFinite(b.metrics?.[k]));
  if (missing.length) return { status: 'inconclusive', reasons: missing.map(k => `${k}: unknown`), fair: true };
  // Same frozen request on both sides: a metric trade-off is an algorithm regression, not a user compromise.
  const worse = th.metrics.filter(k => b.metrics[k] < a.metrics[k] * th.keep_ratio);
  if (worse.length) return { status: 'regression', reasons: worse.map(k => `${k}: ${b.metrics[k]} < ${a.metrics[k]}`), fair: true };
  const better = th.metrics.filter(k => b.metrics[k] >= a.metrics[k] * th.improvement_ratio);
  return better.length ? { status: 'improved', reasons: better.map(k => `${k} >= x${th.improvement_ratio}`), fair: true }
    : { status: 'unchanged', reasons: ['no metric reached the improvement threshold'], fair: true };
}

// Verdict over all tasks. Any regression anywhere blocks. Improvement requires enough independent tasks.
export function summarizeComparison(protocol, results) {
  const th = protocol.thresholds;
  const byTier = Object.fromEntries(EVIDENCE_TIERS.map(t => [t, Object.fromEntries(RESULT_CLASSES.map(c => [c, 0]))]));
  for (const r of results) byTier[r.tier][r.status]++;
  const reasons = [], all = results.length;
  const unfair = results.filter(r => r.fair === false).map(r => r.task);
  const independent = results.filter(r => r.tier === 'independent');
  const regressions = results.filter(r => r.status === 'regression').map(r => `${r.tier}:${r.task}`);
  const inconclusive = results.filter(r => r.status === 'inconclusive').length;
  let verdict;
  if (unfair.length) { verdict = 'inconclusive'; reasons.push('unequal or unmetered budget: ' + unfair.join(', ')); }
  else if (regressions.length) { verdict = 'regression'; reasons.push('regressions: ' + regressions.join(', ')); }
  else if (all && inconclusive / all > th.max_inconclusive_fraction) { verdict = 'inconclusive'; reasons.push(`inconclusive ${inconclusive}/${all} above ${th.max_inconclusive_fraction}`); }
  else if (independent.length < th.min_independent_tasks) { verdict = 'inconclusive'; reasons.push(`independent tasks ${independent.length} < ${th.min_independent_tasks}; program tests and validation are not evidence of gain`); }
  else if (byTier.independent.improved >= th.min_improved_independent) { verdict = 'improved'; reasons.push(`improved on ${byTier.independent.improved} independent tasks without regressions`); }
  else { verdict = 'unchanged'; reasons.push('no independent improvement; keep baseline'); }
  return { verdict, keep_baseline: verdict !== 'improved', reasons, by_tier: byTier };
}

// Run both sides on every task. Each side gets a fresh logical budget of exactly budget_per_side;
// the runtime fingerprint must not change. `runSide(sideId, task, {budget, control})` returns
// {status, metrics, constraints, calculations:{used,budget}}; direct PoB calls in this scope are charged to `control`.
export function runComparison(protocol, { runSide, fingerprint, out = null, notify = () => {} }) {
  verifyProtocol(protocol);
  if (typeof runSide !== 'function' || typeof fingerprint !== 'function') throw Error('runSide and fingerprint functions are required');
  if (out && fs.existsSync(path.join(out, 'comparison.json'))) throw Error('Output already contains a comparison; use a new directory');
  const report = { schema: 'poe-search-compare-report/1', protocol, started_at: new Date().toISOString(), results: [] };
  const save = () => out && atomicJson(path.join(out, 'comparison.json'), report);
  if (out) atomicJson(path.join(out, 'protocol.json'), protocol);
  const check = () => { if (fingerprint() !== protocol.fingerprint) throw Error('Code/data changed during comparison'); };
  try {
    for (const task of protocol.tasks) {
      const row = { task: task.id, tier: task.tier, request_sha256: task.request_sha256 };
      for (const side of ['baseline', 'candidate']) {
        check(); notify(`${task.id}: ${side}`);
        const control = calculationControl({ limit: protocol.budget_per_side });
        let r;
        try { r = withCalculationControl(control, () => runSide(protocol.sides[side].id, structuredClone(task), { budget: protocol.budget_per_side, control })); }
        catch (e) { if (!e.stopped) throw e; r = { status: 'stopped', error: e.message }; }
        // A nested control (e.g. generate) replaces this scope, so its count adds to the outer one.
        // Without a nested report, the outer control enforced the protocol limit itself.
        const nested = r?.calculations ?? null, own = Number.isFinite(nested?.used);
        row[side] = { status: r?.status ?? 'not_evaluated', metrics: r?.metrics ?? null, constraints: r?.constraints ?? null, error: r?.error ?? null,
          calculations: { budget: own ? nested.budget ?? null : protocol.budget_per_side, used: own ? nested.used + control.used : control.used || null, outer_used: control.used, stop: control.reason } };
        check();
      }
      Object.assign(row, classifyPair(protocol, row.baseline, row.candidate));
      report.results.push(row); save();
    }
    report.summary = summarizeComparison(protocol, report.results);
    report.finished_at = new Date().toISOString();
    report.limits = ['PoB numbers are conditional calculations, not gameplay tests', 'Timing is not controlled', 'Prices and availability are only as good as the frozen inputs'];
    save(); return report;
  } catch (e) { report.error = e.message; report.failed_at = new Date().toISOString(); save(); throw e; }
}

// CLI handler (not wired in agent.mjs yet): `compare verify|summary <dir>` reads saved artifacts only.
export function searchCompareCommand(args) {
  const { positional } = flags(args);
  const [op, dir] = positional;
  if (!dir) throw Error('Use compare verify|summary <comparison dir>');
  const protocol = readJson(path.join(dir, 'protocol.json'));
  if (op === 'verify') return { protocol_sha256: protocol.protocol_sha256, valid: verifyProtocol(protocol) };
  if (op === 'summary') {
    verifyProtocol(protocol);
    const report = readJson(path.join(dir, 'comparison.json'));
    if (report.protocol?.protocol_sha256 !== protocol.protocol_sha256) throw Error('Report does not belong to this protocol');
    // Recompute from stored rows: a hand-edited verdict cannot pass.
    const results = report.results.map(r => ({ ...r, ...classifyPair(protocol, r.baseline, r.candidate) }));
    return { ...summarizeComparison(protocol, results), tasks: results.map(r => ({ task: r.task, tier: r.tier, status: r.status, reasons: r.reasons })), complete: !!report.finished_at };
  }
  throw Error('Use compare verify|summary <comparison dir>');
}
export const searchCompareHelp = { 'compare verify|summary <dir>': 'Fair search comparison artifacts: protocol hash check and verdict recomputed from stored rows (equal budget, frozen inputs, tiers).' };
