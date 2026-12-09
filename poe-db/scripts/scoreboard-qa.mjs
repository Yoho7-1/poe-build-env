// Artifact QA of a stored scoreboard run: re-verifies every delivered prototype independently of the workflow that
// produced it (share code export/import round trip, fresh replay without the calculation cache, state key and main
// skill identity, ASCII PoB Notes, RU guide sanity, saved claims) and summarises Final Support evidence.
// Engine use is metered: limit = per-task allowance x delivered tasks. A run stopped by the limit is partial, never pass.
// Unknown never passes: a missing expected run, scenario or support evidence leaves the check unknown.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { runPob, exportCode, importCode, decodeBuild } from './pob.mjs';
import { calculatedState, replayDifferences } from './design-state.mjs';
import { calculationControl, withCalculationControl } from './calculation-control.mjs';
import { operationLock } from './operation-lock.mjs';
import { atomicJson, readJson, dbRoot, projectRoot } from './workspace.mjs';
import { strengthWarnings, compactStrength, strengthRatio, seedScope, DEFAULT_STRENGTH_RATIO } from './scoreboard-strength.mjs';

export const QA_SCHEMA = 'poe-scoreboard-qa/1';
// exportCode: base + reimport (2); importCode: import + re-save recompute + answer (3); fresh replay (1).
export const QA_CALLS_PER_TASK = 6;
const GUIDE_METRICS = ['boss_dps', 'ehp', 'life', 'mana_sustain'];
const HASHED = ['prototype.xml', 'prototype-state.json', 'guide-RU.md', 'final-support-evidence.json', 'quote-requests.json'];
const expectedRun = id => tryJson(path.join(dbRoot, 'cache/calculations', id + '.json'));
const DEFAULT_ENGINE = { runPob, exportCode, importCode, decodeBuild, calculatedState, replayDifferences, expectedRun };

const tryJson = file => { try { return readJson(file); } catch { return null; } };
const hash = file => fs.existsSync(file) ? createHash('sha256').update(fs.readFileSync(file)).digest('hex') : null;
const rel = p => path.relative(projectRoot, p).replaceAll('\\', '/');
const check = (status, detail = null) => ({ status, detail });
const stoppedError = e => e?.stopped === true;

// The verdict of a craft/acquisition budget estimate, kept apart from the `budget` criterion (which needs quotes).
// Reads report.craft_budget (design-workflow / price-finalize craftBudgetReport); report.budget.craft_estimate|estimate are
// accepted as legacy shapes. Absent -> null (the counter stays inert).
export const BUDGET_ESTIMATE_VERDICTS = Object.freeze(['estimated_within_budget', 'estimated_over_budget']);
export function budgetEstimate(report) {
  // Workflow writes report.craft_budget (rare-craft-price craftBudget); 'omitted' means craft pricing was not requested.
  const cb = report?.craft_budget && report.craft_budget.status !== 'omitted' ? report.craft_budget : null;
  const e = cb ?? report?.budget?.craft_estimate ?? report?.budget?.estimate ?? null;
  const v = typeof e === 'string' ? e : e?.verdict ?? e?.status ?? null;
  return typeof v === 'string' ? v : null;
}
export function countBudgetEstimates(values) {
  const present = values.filter(v => v != null);
  if (!present.length) return null;
  return { estimated_within_budget: present.filter(v => v === 'estimated_within_budget').length,
    estimated_over_budget: present.filter(v => v === 'estimated_over_budget').length,
    other: present.filter(v => !BUDGET_ESTIMATE_VERDICTS.includes(v)).length, absent: values.length - present.length,
    budget_by_craft_estimate: present.filter(v => BUDGET_ESTIMATE_VERDICTS.includes(v)).length,
    note: 'Estimate only; the budget criterion still needs dated quotes' };
}
// Per-rare craft estimate counts of a workflow report (design-workflow craftEstimateCounts -> report.craft_estimates).
// Absent -> null; not requested -> omitted (shown as omitted, never as zero estimates).
export function craftEstimates(report) {
  const c = report?.craft_estimates;
  if (!c) return null;
  if (c.status === 'omitted') return { status: 'omitted', reason: c.reason ?? null };
  const rows = Array.isArray(c.rows) ? c.rows : [];
  const unknown = Number.isFinite(c.unknown) ? c.unknown : null;
  const withReason = rows.filter(r => r.status !== 'estimated' && r.reason != null).length;
  return { status: 'counted', rares: c.rares ?? null, estimated: c.estimated ?? null, complete: c.complete ?? null, unknown,
    unknown_with_reason: withReason, unknown_without_reason: unknown == null ? null : unknown - withReason,
    by_reason: Object.fromEntries(Object.entries(c.by_reason ?? {}).filter(([k]) => k !== 'none')) };
}
export function countCraftEstimates(values) {
  const present = values.filter(v => v != null);
  if (!present.length) return null;
  const counted = present.filter(v => v.status === 'counted'), sum = k => counted.every(v => Number.isFinite(v[k])) ? counted.reduce((s, v) => s + v[k], 0) : null;
  const by_reason = {};
  for (const v of counted) for (const [k, n] of Object.entries(v.by_reason ?? {})) by_reason[k] = (by_reason[k] ?? 0) + n;
  return { tasks_counted: counted.length, tasks_omitted: present.filter(v => v.status === 'omitted').length, absent: values.length - present.length,
    rares: sum('rares'), rares_with_craft_estimate: sum('estimated'), complete: sum('complete'), rares_unknown_with_reason: sum('unknown_with_reason'),
    rares_unknown_without_reason: sum('unknown_without_reason'), by_reason,
    note: 'craft-lab-v2 estimates; never quotes, never a budget pass' };
}

// Price classes of the delivered kit ledger (report.budget, poe-kit-budget/2) and the split of what still blocks the
// budget (quote-requests rows). Confirmed classes stay apart: user quote, market_snapshot_confirmed (poe.ninja line),
// craft_upper_bound_confirmed (craft model, relaxed gate by user decision 09.12.2026), rule_confirmed (vendor gems).
export const PRICE_CLASSES = Object.freeze(['exact', 'market_snapshot_confirmed', 'craft_upper_bound_confirmed', 'rule_confirmed', 'estimated', 'unknown']);
const blockerOf = r => r.kind === 'tree_transformation' ? 'rare_or_tree' : r.acquisition?.schema === 'poe-rare-acquisition/1' ? 'rare_or_tree'
  : /^\s*Rarity:\s*(MAGIC|NORMAL)\s*$/im.test(r.description ?? '') ? 'flask_or_magic' : 'no_line_or_ambiguous';
export function priceClasses(report, quotes) {
  const rows = report?.budget?.components;
  if (!Array.isArray(rows)) return null;
  const by_class = Object.fromEntries(PRICE_CLASSES.map(k => [k, rows.filter(r => r.cost_class === k).length]));
  const blockers = { rare_or_tree: 0, flask_or_magic: 0, no_line_or_ambiguous: 0 };
  for (const r of quotes?.requests ?? []) blockers[blockerOf(r)]++;
  return { by_class, budget_blockers: quotes ? blockers : null, relies_on_craft_estimates: by_class.craft_upper_bound_confirmed > 0 };
}
export function countPriceClasses(values) {
  const present = values.filter(v => v != null);
  if (!present.length) return null;
  const sum = (o, k) => present.reduce((n, v) => n + (v[o]?.[k] ?? 0), 0);
  return { tasks_counted: present.length, absent: values.length - present.length,
    by_class: Object.fromEntries(PRICE_CLASSES.map(k => [k, sum('by_class', k)])),
    budget_blockers: Object.fromEntries(['rare_or_tree', 'flask_or_magic', 'no_line_or_ambiguous'].map(k => [k, sum('budget_blockers', k)])),
    tasks_relying_on_craft_estimates: present.filter(v => v.relies_on_craft_estimates).length,
    note: 'Only exact rows are user quotes; market_snapshot_confirmed and craft_upper_bound_confirmed are confirmed by user decision 09.12.2026' };
}

export function supportSummary(evidence) {
  if (!evidence) return { status: 'unknown', reason: 'final_support_evidence_missing' };
  const probes = Array.isArray(evidence.probes) ? evidence.probes : [];
  const by_status = {};
  for (const p of probes) by_status[p.status ?? 'unknown'] = (by_status[p.status ?? 'unknown'] ?? 0) + 1;
  const non_positive = probes.filter(p => !/^damage_positive/.test(p.status ?? '')).map(p => ({ name: p.name, status: p.status ?? null }));
  return { status: evidence.status ?? 'unknown', policy: evidence.policy ?? null, probes: probes.length, by_status, non_positive,
    strong_supports: evidence.strong_supports ?? null, budget: evidence.budget ?? null,
    note: 'Positive damage does not certify a Support as strong; utility stays unknown unless measured' };
}

// Saved state must not claim more than PoB modelled.
function claimsCheck(saved) {
  if (!saved) return check('unknown', 'prototype_state_missing');
  const items = saved.checks?.items;
  if (/numbers are a lower bound/.test(JSON.stringify(items ?? null))) return check('fail', 'false numeric lower-bound claim');
  if (items?.author_unparsed > 0 && items.effect_direction !== 'unknown') return check('fail', 'unparsed author lines with a known effect direction');
  return check('pass');
}

function notesCheck(bytes, engine) {
  try {
    const root = engine.decodeBuild(bytes).root, notes = typeof root?.Notes === 'string' ? root.Notes : root?.Notes?.text ?? '';
    const bad = notes.match(/[^\x20-\x7E\r\n\t]/g);
    return bad ? check('fail', { non_ascii: [...new Set(bad)].slice(0, 10) }) : check('pass', { length: notes.length });
  } catch (e) { return check('unknown', e.message); }
}

export function guideCheck(text, { report, saved, support }) {
  if (text == null) return check('fail', 'guide_missing');
  const problems = [];
  if (/\bNaN\b|\bundefined\b/.test(text)) problems.push('NaN_or_undefined');
  for (const k of GUIDE_METRICS) if (Number.isFinite(report?.metrics?.[k]) && !text.includes(String(report.metrics[k]))) problems.push('metric:' + k);
  const supports = saved?.validation?.applied_supports ?? support?.baseline?.applied_supports ?? null;
  for (const s of supports ?? []) if (s?.name && !text.includes(s.name)) problems.push('support:' + s.name);
  const scenario = saved?.scenario?.name ?? null;
  if (scenario && !text.includes(scenario)) problems.push('scenario');
  if (problems.length) return check('fail', problems);
  return check(supports && scenario ? 'pass' : 'unknown', supports && scenario ? null : 'supports_or_scenario_unknown');
}

const statusOf = checks => { const s = Object.values(checks).map(c => c.status);
  return s.includes('fail') ? 'fail' : s.includes('not_checked') ? 'partial' : s.includes('unknown') ? 'unknown' : 'pass'; };

export function classify({ delivered, qa, request_fit, certified }) {
  if (!delivered) return 'no_delivery';
  if (qa === 'fail') return 'qa_failed';
  if (qa !== 'pass') return 'unverified';
  return request_fit === true && certified === true ? 'ready' : 'conditional';
}

function qaTask({ row, taskDir, outDir, engine, control }) {
  const report = tryJson(path.join(taskDir, 'report.json'));
  const base = { task: row.task, request_fit: row.constraints?.request_fit ?? null, certified: row.certified === true, budget_estimate: budgetEstimate(report) };
  if (!report?.prototype) {
    const g = tryJson(path.join(taskDir, 'generation', 'report.json'));
    return { ...base, delivered: false, qa: 'not_applicable', classification: 'no_delivery', checks: {},
      classification_note: 'request_not_delivered_not_proven_impossible',
      reasons: g?.prototypes?.map(p => ({ id: p.id, status: p.status, reason: p.reason ?? null, failures: p.failures?.map(f => ({ code: f.code, detail: f.detail })) ?? [] })) ?? null };
  }
  const source = path.join(taskDir, typeof report.prototype === 'string' ? path.basename(report.prototype) : 'prototype.xml');
  const saved = tryJson(path.join(taskDir, 'prototype-state.json')), support = tryJson(path.join(taskDir, 'final-support-evidence.json'));
  const guidePath = path.join(taskDir, 'guide-RU.md'), guide = fs.existsSync(guidePath) ? fs.readFileSync(guidePath, 'utf8') : null;
  const checks = { claims: claimsCheck(saved), guide_ru: guideCheck(guide, { report, saved, support }) };
  const result = { ...base, delivered: true, checks, support: supportSummary(support), prototype: rel(source),
    hashes: Object.fromEntries(HASHED.map(f => [f, hash(path.join(taskDir, f))])) };
  const engineChecks = ['notes_ascii', 'share_round_trip', 'import_round_trip', 'fresh_replay', 'identity'];
  if (!fs.existsSync(source)) { for (const k of engineChecks) checks[k] = check('fail', 'prototype_missing'); return finish(result); }
  const bytes = fs.readFileSync(source);
  checks.notes_ascii = notesCheck(bytes, engine);
  const scenario = saved?.scenario?.name ?? support?.baseline?.scenario ?? null;
  const expected = support?.baseline?.calculation_id ? (engine.expectedRun ?? expectedRun)(support.baseline.calculation_id) : null;
  const pending = ['share_round_trip', 'import_round_trip', 'fresh_replay', 'identity'];
  if (!scenario) { for (const k of pending) checks[k] = check('unknown', 'scenario_unknown'); return finish(result); }
  if (control.used + control.perTask > control.limit) { for (const k of pending) checks[k] = check('not_checked', 'calculation_limit'); return finish(result); }
  const target = path.join(outDir, row.task); fs.mkdirSync(target, { recursive: true });
  const step = (name, work) => { if (control.reason) { checks[name] = check('not_checked', control.reason); return null; }
    try { return work(); } catch (e) { checks[name] = check(stoppedError(e) ? 'not_checked' : 'fail', e.message); if (stoppedError(e)) control.stopped = e.message; return null; } };
  const share = step('share_round_trip', () => {
    const s = engine.exportCode(bytes, { scenario }); fs.writeFileSync(path.join(target, 'import-code.txt'), s.code);
    const eng = s.round_trip?.engine, ok = s.round_trip?.ok === true && s.round_trip?.bytes_equal === true && Array.isArray(eng?.mismatches) && !eng.mismatches.length;
    checks.share_round_trip = check(ok ? 'pass' : 'fail', { bytes_equal: s.round_trip?.bytes_equal ?? null, compared_stats: eng?.compared_stats ?? null, mismatches: eng?.mismatches?.length ?? null, normalized_by_pob: s.normalized_by_pob ?? null });
    return s; });
  if (share) step('import_round_trip', () => {
    const saveXml = path.join(target, 'imported.xml'); fs.rmSync(saveXml, { force: true });
    const imp = engine.importCode(share.code, { saveXml, scenario, full: true }), rt = imp.import?.round_trip;
    checks.import_round_trip = check(rt?.ok === true && Array.isArray(rt.mismatches) && !rt.mismatches.length ? 'pass' : 'fail', { compared_stats: rt?.compared_stats ?? null, mismatches: rt?.mismatches?.length ?? null });
  });
  else checks.import_round_trip ??= check('not_checked', 'share_round_trip_failed');
  const fresh = step('fresh_replay', () => {
    const run = engine.runPob({ input: bytes, scenario, full: true, noCache: true });
    if (!expected) checks.fresh_replay = check('unknown', 'expected_calculation_missing');
    else { const differences = engine.replayDifferences(expected, run); checks.fresh_replay = check(differences.length ? 'fail' : 'pass', { differences, cache_hit: run.cache_hit ?? null }); }
    return run; });
  if (fresh) try {
    const state = engine.calculatedState({ xml: bytes.toString('utf8'), run: fresh, scenario, authorItems: saved?.author_items ?? false });
    const wantSkill = support?.baseline?.main_skill?.id ?? null;
    const detail = { valid: state.validation?.valid ?? null, key_match: saved?.key ? state.key === saved.key : null, main_skill: fresh.main_skill?.id ?? null, expected_main_skill: wantSkill, failures: state.validation?.failures ?? null };
    const parts = [detail.valid, detail.key_match, wantSkill == null ? null : detail.main_skill === wantSkill];
    checks.identity = check(parts.includes(false) ? 'fail' : parts.includes(null) ? 'unknown' : 'pass', detail);
    result.engine_warnings = fresh.engine_warnings ?? null;
    result.resource_assessment = state.checks?.resources?.assessment ?? null;
  } catch (e) { checks.identity = check('fail', e.message); }
  else checks.identity ??= check('not_checked', 'fresh_replay_failed');
  atomicJson(path.join(target, 'verification.json'), { task: row.task, scenario, checks, engine_warnings: result.engine_warnings ?? null });
  return finish(result);
}
function finish(result) {
  result.qa = statusOf(result.checks);
  result.classification = classify(result);
  return result;
}

export function summarizeQa(rows, control) {
  const count = f => rows.filter(f).length, delivered = rows.filter(r => r.delivered);
  const classification = {}; for (const r of rows) classification[r.classification] = (classification[r.classification] ?? 0) + 1;
  const by_status = {}; let probes = 0;
  for (const r of delivered) { probes += r.support?.probes ?? 0; for (const [k, n] of Object.entries(r.support?.by_status ?? {})) by_status[k] = (by_status[k] ?? 0) + n; }
  const complete = !control.stopped && delivered.every(r => r.qa !== 'partial');
  const qa = { pass: count(r => r.qa === 'pass'), fail: count(r => r.qa === 'fail'), unknown: count(r => r.qa === 'unknown'), partial: count(r => r.qa === 'partial') };
  const out = { tasks: rows.length, delivered: delivered.length, qa, classification,
    failed_checks: delivered.flatMap(r => Object.entries(r.checks).filter(([, c]) => c.status === 'fail').map(([k]) => `${r.task}:${k}`)),
    unknown_checks: delivered.flatMap(r => Object.entries(r.checks).filter(([, c]) => c.status === 'unknown').map(([k]) => `${r.task}:${k}`)),
    support: { probes, by_status, non_positive: delivered.flatMap(r => (r.support?.non_positive ?? []).map(p => `${r.task}:${p.name}:${p.status}`)), missing: count(r => r.delivered && r.support?.status === 'unknown') },
    calculations: { used: control.used, limit: control.limit, per_task: control.perTask ?? QA_CALLS_PER_TASK, stopped: control.stopped ?? null },
    complete, verdict: !complete ? 'partial' : qa.fail ? 'fail' : qa.unknown ? 'unknown' : 'pass' };
  const est = countBudgetEstimates(rows.map(r => r.budget_estimate));
  if (est) out.budget_estimate = est;
  // Informational only: computed after verdict/classification and never read by them.
  if (rows.some(r => r.strength)) out.strength_warnings = { tasks_with_warning: count(r => r.strength?.status === 'warning'), unknown_tasks: count(r => r.strength?.status === 'unknown'),
    warnings: rows.flatMap(r => r.strength?.warnings ?? []), informational: true, note: 'Does not change qa, classification or verdict' };
  return out;
}

export function qaScoreboard({ dir, out = null, only = null, engine = DEFAULT_ENGINE, lock = operationLock, perTask = QA_CALLS_PER_TASK, fingerprint = null, strength = {}, notify = () => {} } = {}) {
  if (!dir) throw Error('--dir <scoreboard dir> is required');
  strengthRatio(strength?.ratio ?? DEFAULT_STRENGTH_RATIO); seedScope(strength?.scope ?? 'fallback');
  const root = path.resolve(dir), sb = readJson(path.join(root, 'scoreboard.json'));
  const rows = only ? sb.rows.filter(r => only.includes(r.task)) : sb.rows;
  if (only && rows.length !== only.length) throw Error('Task id not in this scoreboard: ' + only.filter(id => !sb.rows.some(r => r.task === id)).join(','));
  const outDir = path.resolve(out ?? path.join(root, 'qa'));
  const delivered = rows.filter(r => tryJson(path.join(root, 'tasks', r.task, 'report.json'))?.prototype).length;
  const limit = perTask * delivered, control = calculationControl({ limit });
  const state = { get used() { return control.used; }, limit, perTask, get reason() { return control.reason; }, stopped: null };
  const release = lock(projectRoot, process.env.POE_OPERATION_TOKEN);
  const results = [];
  try {
    fs.mkdirSync(outDir, { recursive: true });
    withCalculationControl(control, () => {
      for (const row of rows) { notify(`${row.task}: qa`); results.push(qaTask({ row, taskDir: path.join(root, 'tasks', row.task), outDir, engine, control: state })); }
    });
  } finally { release?.(); }
  // Strength: read-only artifacts, no engine calls; failure to read a baseline is reported, not fatal.
  let sw = null, strengthError = null;
  try { sw = strengthWarnings({ ...sb, rows }, { dir: root, baseline: strength?.baseline ?? null, ratio: strength?.ratio ?? DEFAULT_STRENGTH_RATIO, scope: strength?.scope ?? 'fallback' }); } catch (e) { strengthError = e.message; }
  for (const r of results) { const t = sw?.tasks.find(x => x.task === r.task); r.strength = t ? { status: t.status, warnings: sw.warnings.filter(w => w.startsWith(r.task + ':')), seed_notes: t.seed_notes.length, unknown: t.unknown.length } : { status: 'unknown', warnings: [], unknown: null, error: strengthError }; }
  const fp = fingerprint?.() ?? null;
  const qa = { schema: QA_SCHEMA, scoreboard: rel(root), scoreboard_fingerprint: sb.fingerprint ?? null, scoreboard_complete: !!sb.complete,
    code_fingerprint: fp, same_code: fp == null ? null : fp === sb.fingerprint, checked_at: new Date().toISOString(),
    selection: only ?? 'all', summary: summarizeQa(results, state), strength: sw ? compactStrength(sw) : { error: strengthError }, rows: results,
    limits: ['PoB numbers are conditional calculations, not gameplay tests', 'QA re-verifies delivered artifacts; it does not certify gameplay strength or acquisition', 'Unknown never passes; a partial QA (call limit) is not a pass'] };
  atomicJson(path.join(outDir, 'qa.json'), qa);
  return qa;
}

export const compactQa = qa => ({ scoreboard: qa.scoreboard, same_code: qa.same_code, summary: qa.summary,
  rows: qa.rows.map(r => ({ task: r.task, classification: r.classification, qa: r.qa, fit: r.request_fit == null ? 'unknown' : r.request_fit ? 'pass' : 'fail',
    checks: Object.fromEntries(Object.entries(r.checks).map(([k, c]) => [k, c.status])), support: r.support ? `${r.support.probes ?? 0} probes, non-positive ${r.support.non_positive?.length ?? '?'}` : null, strength: r.strength?.status ?? null })) });
