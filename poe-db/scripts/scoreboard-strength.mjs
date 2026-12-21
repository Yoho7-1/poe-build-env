// Informational strength signal for a scoreboard: is the delivered prototype much weaker than the best corpus seed of the
// same task (generation/report.json) and/or the same task on a baseline scoreboard? It never changes gates, request fit,
// certification, QA verdicts or the denominator. Unknown metrics stay unknown: no warning and never zero.
// Seeds may be rejected (illegal items, broken links): their numbers are kept as a reference with status and failure codes,
// because a delivered fallback far below a rejected seed is exactly what the gates do not show.
import path from 'node:path';
import { readJson, projectRoot } from './workspace.mjs';

export const STRENGTH_METRICS = Object.freeze(['boss_dps', 'ehp', 'weakest_max_hit']);
export const DEFAULT_STRENGTH_RATIO = 0.25;
const num = v => typeof v === 'number' && Number.isFinite(v) ? v : null;
const tryJson = f => { try { return readJson(f); } catch { return null; } };
const rel = p => path.relative(projectRoot, p).replaceAll('\\', '/');

export function strengthRatio(value = DEFAULT_STRENGTH_RATIO) {
  const r = Number(value);
  if (!(r > 0 && r < 1)) throw Error('--strength-ratio must be a number in (0, 1), e.g. 0.25 = warn when delivered < 25% of the reference');
  return r;
}
export const strengthReason = (ratio, scope = 'fallback') => `warning when delivered < ${ratio} x reference (${Math.round(100 / ratio) / 100}x weaker) on ${STRENGTH_METRICS.join('/')}; references: best corpus seed of the task (any status; ${scope === 'all' ? 'always warns' : 'warns only when the delivered prototype is a generator fallback, otherwise a seed_note'}) and the same task on --baseline; informational only, gates/request_fit/certified/QA verdict unchanged; unknown metric -> unknown`;

// Best finite value per metric among corpus seeds; null when the generation report has no seeds.
export function seedReference(generation) {
  const seeds = (generation?.prototypes ?? []).filter(p => p?.origin === 'corpus_seed');
  if (!seeds.length) return null;
  return Object.fromEntries(STRENGTH_METRICS.map(k => {
    let best = null;
    for (const p of seeds) { const v = num(p.metrics?.[k]); if (v != null && (best == null || v > best.value)) best = { value: v, id: p.id ?? null, status: p.status ?? null, failures: [...new Set((p.failures ?? []).map(f => f?.code).filter(Boolean))] }; }
    return [k, best];
  }));
}

// Which generation prototype was delivered: report.coverage.replay.state_file = <id>.xml.state.json. Unknown -> null.
export function deliveredOrigin(report, generation) {
  const file = report?.coverage?.replay?.state_file;
  const id = typeof file === 'string' ? file.split(/[\\/]/).pop().replace(/\.xml\.state\.json$/, '') : null;
  const p = id ? (generation?.prototypes ?? []).find(x => x?.id === id) : null;
  return { id: p ? id : null, origin: p?.origin ?? null };
}

// Seed scope: 'fallback' (default) - seed comparisons warn only when the delivered prototype is not a corpus seed (the generator
// fell back); when a seed was delivered, a stronger rejected seed is a seed_note (seed choice is the gates' job). 'all' - always warn.
export const SEED_SCOPES = Object.freeze(['fallback', 'all']);
export function seedScope(value = 'fallback') { if (!SEED_SCOPES.includes(value)) throw Error('--seed-scope must be fallback or all'); return value; }

// One delivered row against its references. `row` is a scoreboard row (metrics, status). seeds/baselineRow: undefined = not
// requested, null = requested but absent (unknown).
export function taskStrength(row, { seeds = undefined, baselineRow = undefined, ratio = DEFAULT_STRENGTH_RATIO, origin = null, scope = 'fallback' } = {}) {
  if (row?.status === 'no_prototype') return { status: 'not_applicable', reason: 'no_delivery', delivered_origin: null, warnings: [], seed_notes: [], unknown: [] };
  const warnings = [], seed_notes = [], unknown = [], ok = [];
  const seedSink = scope === 'all' || (origin != null && origin !== 'corpus_seed') ? warnings : origin === 'corpus_seed' ? seed_notes : null;
  const compare = (reference, metric, ref, meta, sink = warnings) => {
    const delivered = num(row?.metrics?.[metric]);
    if (delivered == null || ref == null) { unknown.push({ metric, reference, reason: delivered == null ? 'delivered_metric_unknown' : `${reference}_metric_unknown` }); return; }
    if (!(ref > 0 && delivered < ratio * ref)) { ok.push(`${reference}:${metric}`); return; }
    const w = { metric, reference, delivered, reference_value: ref, ratio: Math.round(delivered / ref * 1e4) / 1e4, ...meta };
    if (sink) sink.push(w); else unknown.push({ metric, reference, reason: 'delivered_origin_unknown', would_warn: w });
  };
  if (seeds === null) unknown.push({ metric: '*', reference: 'seed', reason: 'no_seed_candidates' });
  else if (seeds !== undefined) for (const k of STRENGTH_METRICS) { const s = seeds[k]; compare('seed', k, s?.value ?? null, s ? { reference_id: s.id, reference_status: s.status, reference_failures: s.failures } : {}, seedSink); }
  if (baselineRow === null) unknown.push({ metric: '*', reference: 'baseline', reason: 'baseline_task_missing' });
  else if (baselineRow !== undefined) for (const k of STRENGTH_METRICS) compare('baseline', k, num(baselineRow.metrics?.[k]), { reference_status: baselineRow.status ?? null });
  return { status: warnings.length ? 'warning' : unknown.length ? 'unknown' : ok.length || seed_notes.length ? 'ok' : 'unknown', delivered_origin: origin, warnings, seed_notes, unknown };
}

const label = (task, w) => `${task}:${w.reference}:${w.metric} ${w.delivered} < ${w.reference_value}${w.reference_id ? ` (${w.reference_id}${w.reference_status ? ', ' + w.reference_status : ''})` : ''}`;

// Whole scoreboard. dir = the scoreboard directory (tasks/<id>/{report,generation/report}.json); baseline = baseline scoreboard dir.
export function strengthWarnings(sb, { dir, baseline = null, ratio = DEFAULT_STRENGTH_RATIO, scope = 'fallback' } = {}) {
  ratio = strengthRatio(ratio); scope = seedScope(scope);
  let base = null, baseInfo = null;
  if (baseline) {
    const bdir = path.resolve(baseline); base = readJson(path.join(bdir, 'scoreboard.json'));
    baseInfo = { dir: rel(bdir), fingerprint: base.fingerprint ?? null, complete: !!base.complete, same_task_set: base.task_set_sha256 === sb.task_set_sha256, same_policy: base.policy_sha256 === sb.policy_sha256, same_code: base.fingerprint === sb.fingerprint };
  }
  const tasks = (sb.rows ?? []).map(row => {
    const tdir = dir ? path.join(path.resolve(dir), 'tasks', row.task) : null;
    const gen = tdir ? tryJson(path.join(tdir, 'generation', 'report.json')) : null;
    const seeds = tdir ? (gen ? seedReference(gen) : null) : undefined;
    const delivered = tdir ? deliveredOrigin(tryJson(path.join(tdir, 'report.json')), gen) : { id: null, origin: null };
    const baselineRow = base ? base.rows?.find(r => r.task === row.task) ?? null : undefined;
    return { task: row.task, delivered_id: delivered.id, ...taskStrength(row, { seeds, baselineRow, ratio, origin: delivered.origin, scope }) };
  });
  const by = s => tasks.filter(t => t.status === s).map(t => t.task);
  return { ratio, seed_scope: scope, reason: strengthReason(ratio, scope), baseline: baseInfo, informational: true,
    tasks_with_warning: by('warning').length, unknown_tasks: by('unknown').length,
    warnings: tasks.flatMap(t => t.warnings.map(w => label(t.task, w))), seed_notes: tasks.flatMap(t => t.seed_notes.map(w => label(t.task, w))), tasks };
}

// Short form for summaries and CLI output.
export const compactStrength = s => s ? { ratio: s.ratio, seed_scope: s.seed_scope, reason: s.reason, baseline: s.baseline?.dir ?? null, baseline_same_task_set: s.baseline?.same_task_set ?? null,
  tasks_with_warning: s.tasks_with_warning, unknown_tasks: s.unknown_tasks, warnings: s.warnings, seed_notes: s.seed_notes?.length ?? 0, informational: true } : null;
export const strengthStatus = (s, task) => s?.tasks?.find(t => t.task === task)?.status ?? null;
