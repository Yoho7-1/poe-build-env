// E1 scoreboard: end-to-end delivery quality of `design workflow` on a frozen set of neutral tasks.
// One run scores one code version; `compare` judges two stored runs (different code versions) on the same
// task set and per-task budget, reusing the S7 pair/verdict rules (tiers, regressions, unknown != pass).
// Scores are conditional PoB calculations of delivered prototypes, not gameplay tests.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { operationLock } from './operation-lock.mjs';
import { runtimeFingerprint, learningStatus } from './learning.mjs';
import { readCards } from './corpus-learn.mjs';
import { generate, loadGems } from './design-generate.mjs';
import { workflow } from './design-workflow.mjs';
import { designHints } from './design-hints.mjs';
import { strengthVs } from './corpus-yardstick.mjs';
import { validateRequest, assertSupportedCriteria, skillThemes } from './design-blueprint.mjs';
import { classifyPair, summarizeComparison, DEFAULT_THRESHOLDS, EVIDENCE_TIERS } from './search-compare.mjs';
import { atomicJson, readJson, flags, projectRoot } from './workspace.mjs';
import { qaScoreboard, compactQa, budgetEstimate, countBudgetEstimates, craftEstimates, countCraftEstimates, priceClasses, countPriceClasses, QA_CALLS_PER_TASK } from './scoreboard-qa.mjs';
import { strengthWarnings, compactStrength, strengthStatus, strengthRatio, seedScope, DEFAULT_STRENGTH_RATIO } from './scoreboard-strength.mjs';

// Stage handoffs and stored reports carry project-relative paths: run/QA from the project root.
const samePath = (a, b) => process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
export function projectRootProblem(cwd = process.cwd()) {
  return samePath(path.resolve(cwd), path.resolve(projectRoot)) ? null
    : `Started from ${path.resolve(cwd)}, not the project root ${path.resolve(projectRoot)}; relative handoff paths resolve from the project root. Run: cd <project root> && node poe-db/scripts/agent.mjs scoreboard ...`;
}

const digest = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
export const SCOREBOARD_SCHEMA = 'poe-scoreboard/1';

// Per-task workflow limits. Changing them changes policy_sha256: runs with different policies are not comparable.
// 26.11.2026 probe: 40 generation calcs left corpus seeds unevaluated (share below the 9-calc seed minimum) and the scratch
// prototype failed requirements; package 35 used 160. refinement 24 = up to three verified architectures x 8.
// robustness 30: a complete check of a probe prototype used 26 (6 stopped after the boss/rare scenarios).
export const DEFAULT_POLICY = Object.freeze({ generation_calcs: 600, refinement_calcs: 24, robustness_calcs: 30, generation_limit: 3, generation_screen: 6, generation_seed: 'none' });

const base = (ascendancy, skill, extra = {}) => ({ schema: 'poe-design-request/1', classes: [{ ascendancy }], skill, themes: [], avoid_themes: [], level: 95, map_tier: 16,
  assumptions: ['Neutral scoreboard task; no personal profile; stated criteria are test conditions, not user preferences'], ...extra });
// Validation tier = the S7 learning regression families; everything else is independent and must not be tuned on.
export const SCOREBOARD_TASKS = Object.freeze([
  { id: 'jugg-ground-slam', tier: 'validation', signature: 'Juggernaut|Ground Slam', kind: 'melee attack', request: base('Juggernaut', 'Ground Slam') },
  { id: 'elem-fireball', tier: 'validation', signature: 'Elementalist|Fireball', kind: 'spell', request: base('Elementalist', 'Fireball') },
  { id: 'necro-srs', tier: 'validation', signature: 'Necromancer|Summon Raging Spirit', kind: 'minion', request: base('Necromancer', 'Summon Raging Spirit') },
  { id: 'deadeye-barrage', tier: 'validation', signature: 'Deadeye|Barrage', kind: 'bow attack', request: base('Deadeye', 'Barrage') },
  { id: 'slayer-cyclone', tier: 'independent', signature: 'Slayer|Cyclone', kind: 'channelled melee', request: base('Slayer', 'Cyclone') },
  { id: 'guardian-skeletons', tier: 'independent', signature: 'Guardian|Summon Skeletons', kind: 'minion, mandatory capped resistances', request: base('Guardian', 'Summon Skeletons', { mandatory: { resistances_capped: true } }) },
  { id: 'occultist-essence-drain', tier: 'independent', signature: 'Occultist|Essence Drain', kind: 'damage over time, EHP priority', request: base('Occultist', 'Essence Drain', { preferences: { priority: 'ehp' } }) },
  { id: 'hiero-holy-flame-totem', tier: 'independent', signature: 'Hierophant|Holy Flame Totem', kind: 'totem, max hit minimum, mana sustain', request: base('Hierophant', 'Holy Flame Totem', { minimum_requirements: { weakest_max_hit: 5000 }, mandatory: { mana_sustained: true } }) },
  { id: 'saboteur-explosive-trap', tier: 'independent', signature: 'Saboteur|Explosive Trap', kind: 'trap, small chaos budget', request: base('Saboteur', 'Explosive Trap', { budget: { amount: 300, currency: 'chaos' }, craft_pricing: { routes: 'basic' } }) },
  { id: 'champion-open-skill', tier: 'independent', signature: 'Champion|*', kind: 'open skill, avoided mechanics, life minimum', request: base('Champion', null, { avoid_themes: ['minion', 'totem', 'trap', 'mine'], minimum_requirements: { life: 4000 } }) }
]);

export const taskSetDigest = tasks => digest(tasks.map(t => ({ id: t.id, tier: t.tier, signature: t.signature, request: t.request })));
const taskBudget = p => p.generation_calcs + p.refinement_calcs + p.robustness_calcs;
const requestFor = (task, policy) => { const r = validateRequest(structuredClone({ ...task.request, robustness: { budget_calcs: policy.robustness_calcs } })); assertSupportedCriteria(r); return r; };

// ---------- scoring one delivered workflow ----------
const tri = c => c == null ? 'unknown' : c ? 'pass' : 'fail';
function criteria(request, report, gems) {
  const out = [], m = report?.metrics ?? {}, add = (name, ok, detail = null) => out.push({ name, status: tri(ok), detail });
  const want = request.classes.map(c => c.ascendancy);
  if (want.length) add('ascendancy', report?.build ? want.includes(report.build.ascendancy) : null, report?.build?.ascendancy ?? null);
  const names = (report?.build?.main_gems ?? []).map(g => g.name);
  const active = names.map(n => [...gems.values()].find(g => g.name === n && !g.is_support)).find(Boolean) ?? null;
  if (request.skill) add('skill', report?.build ? names.some(n => n === request.skill || n.startsWith(request.skill + ' of ')) : null, active?.name ?? null);
  if (request.avoid_themes?.length) {
    const themes = active ? skillThemes(active) : null, hit = themes ? request.avoid_themes.filter(t => themes.includes(t)) : null;
    add('avoid_themes', hit ? !hit.length : null, hit?.length ? hit : null);
  }
  for (const [k, min] of Object.entries(request.minimum_requirements ?? {})) if (min != null) add(`minimum:${k}`, Number.isFinite(m[k]) ? m[k] >= min : null, { value: m[k] ?? null, minimum: min });
  if (request.mandatory?.mana_sustained) add('mandatory:mana_sustained', Number.isFinite(m.mana_sustain) ? m.mana_sustain >= 0 : null, m.mana_sustain ?? null);
  if (request.mandatory?.resistances_capped) { const r = m.resists; const v = r ? ['fire', 'cold', 'lightning'].map(k => r[k]) : null; add('mandatory:resistances_capped', v?.every(Number.isFinite) ? v.every(x => x >= 75) : null, r ?? null); }
  if(Number.isFinite(request.budget?.amount))add('budget',report?.prototype_gate?.within_budget===true&&report?.budget?.status==='within_budget'?true:report?.budget?.status==='over_budget'?false:null,{status:report?.budget?.status??null,amount:request.budget.amount,currency:request.budget.currency,league:request.league??null,platform:request.platform??null});
  // Robustness judges only stated minimums/mandatory criteria; without them it reports no_request_criteria (not applicable).
  const stated = Object.values(request.minimum_requirements ?? {}).some(v => v != null) || Object.values(request.mandatory ?? {}).some(v => v != null);
  const rb = report?.robustness;
  const assessment=rb?.request_assessment;
  const scenarioDone=assessment?.scope==='mandatory_endgame_only'?assessment.status==='done'&&!assessment.missing_mandatory?.length:rb?.status==='done';
  const overall=assessment?.scope==='mandatory_endgame_only'?assessment.overall:rb?.overall;
  if (stated) add('scenarios', scenarioDone && ['pass', 'fail'].includes(overall) ? overall === 'pass' : null, rb ? { status: rb.status, overall: overall ?? null,request_assessment:assessment??null } : null);
  return out;
}

// Stage use is metered even when no prototype (and so no robustness) exists; unmetered stages leave it unknown.
function meteredUse(report) {
  if (Number.isFinite(report?.calculations?.total_used)) return report.calculations.total_used;
  const st = report?.calculations?.stages;
  if (!Array.isArray(st) || !st.length || !st.every(s => Number.isFinite(s.used))) return null;
  const rb = report?.robustness?.budget?.used;
  return st.reduce((n, s) => n + s.used, 0) + (Number.isFinite(rb) ? rb : 0);
}
export function scoreTask(task, report, dir, { gems = loadGems(), policy = DEFAULT_POLICY, ms = null, error = null } = {}) {
  const request = report?.request ?? task.request, list = criteria(request, report, gems);
  const fit = list.some(c => c.status === 'fail') ? false : list.some(c => c.status === 'unknown') ? null : true;
  let quotes = null; try { quotes = readJson(path.join(dir, 'quote-requests.json')); } catch {}
  const gate = report?.prototype_gate ?? null, m = report?.metrics ?? {};
  const valid = !!report?.prototype && report?.coverage?.replay?.valid === true;
  return { task: task.id, tier: task.tier, kind: task.kind, status: valid ? 'passed' : report?.prototype ? 'replay_unconfirmed' : 'no_prototype',
    workflow_status: report?.status ?? null, certified: report?.certified === true, error, budget_estimate: budgetEstimate(report), craft_estimates: craftEstimates(report), price_classes: priceClasses(report, quotes),
    readiness: { eligible: report?.delivery_gate?.eligible ?? gate?.eligible ?? null,
      robustness: report?.robustness?.overall ?? null, payment_warnings: gate?.payment_warnings ?? [] },
    metrics: Object.fromEntries(['boss_dps', 'rare_dps', 'ehp', 'weakest_max_hit', 'life', 'mana_sustain'].map(k => [k, Number.isFinite(m[k]) ? m[k] : null])),
    constraints: { request_fit: fit }, criteria: list,
    unknowns: { mechanics: gate?.unknown_checks?.length ?? null, failed_checks: gate?.failed_checks?.length ?? null, price_requests: quotes?.requests?.length ?? null, feasibility_actions: quotes?.feasibility_actions?.length ?? null },
    build: report?.build ?? null, guide: !!report?.prototype && fs.existsSync(path.join(dir, 'guide-RU.md')),
    calculations: { budget: taskBudget(policy), used: meteredUse(report), stages: report?.calculations?.stages ?? null },
    wall_ms: ms, report: report ? path.relative(projectRoot, path.join(dir, 'report.json')) : null };
}

// Strength against the fair corpus yardstick (criterion K3): sqrt(boss DPS x EHP) of the delivered prototype over the
// median of corpus builds of the same skill on the same configuration. Informational; null when either side is unknown.
export function withYardstick(rows, { gems, hintsOf = designHints } = {}) {
  return rows.map(r => {
    const names = (r.build?.main_gems ?? []).map(g => g.name), gem = names.map(n => [...gems.values()].find(g => g.name === n && !g.is_support)).find(Boolean);
    let y = null; if (gem) try { y = hintsOf({ skill: gem.name, tags: gem.tags ?? [] }).yardstick; } catch { y = null; }
    return { ...r, yardstick: y ? { ratio: strengthVs(r.metrics, y), basis: y.basis, builds: y.builds, weak_reference: y.weak_reference, median_balanced: y.median_balanced, ratio_strong: strengthVs(r.metrics, { median_balanced: y.strong_balanced }), median_boss_dps: y.median_boss_dps, median_ehp: y.median_ehp } : null };
  });
}

export function summarizeScoreboard(rows) {
  const n = rows.length, count = f => rows.filter(f).length, med = a => { const s = a.filter(Number.isFinite).sort((x, y) => x - y), h = s.length >> 1; return s.length ? s.length % 2 ? s[h] : Math.round((s[h - 1] + s[h]) / 2 * 1e4) / 1e4 : null; };
  const tiers = Object.fromEntries(EVIDENCE_TIERS.filter(t => rows.some(r => r.tier === t)).map(t => [t, count(r => r.tier === t)]));
  return { tasks: n, tiers, valid: count(r => r.status === 'passed'), request_fit: { pass: count(r => r.constraints.request_fit === true), fail: count(r => r.constraints.request_fit === false), unknown: count(r => r.constraints.request_fit == null) },
    failed_criteria: rows.flatMap(r => r.criteria.filter(c => c.status === 'fail').map(c => `${r.task}:${c.name}`)),
    unknown_criteria: rows.flatMap(r => r.criteria.filter(c => c.status === 'unknown').map(c => `${r.task}:${c.name}`)),
    certified: count(r => r.certified), errors: rows.filter(r => r.error).map(r => `${r.task}: ${r.error}`),
    readiness: { replay_valid: count(r => r.status === 'passed'), eligible: count(r => r.readiness?.eligible === true),
      eligibility_unknown: count(r => r.readiness?.eligible == null),
      robustness: Object.fromEntries(['pass','fail','not_checked','unknown'].map(k => [k,count(r => (r.readiness?.robustness ?? 'unknown') === k)])),
      payment_warnings: rows.filter(r => r.readiness?.payment_warnings?.length).map(r => r.task) },
    median: Object.fromEntries(['boss_dps', 'ehp', 'weakest_max_hit', 'mana_sustain'].map(k => [k, med(rows.map(r => r.metrics[k]))])),
    ...(r => r.length ? { yardstick: { median_ratio: med(r.map(x => x.yardstick.ratio)), median_ratio_strong: med(r.map(x => x.yardstick.ratio_strong)), below_quarter: r.filter(x => x.yardstick.ratio < 0.25).map(x => x.task), weak_reference: r.filter(x => x.yardstick.weak_reference).map(x => x.task), rated: r.length } } : {})(rows.filter(x => Number.isFinite(x.yardstick?.ratio))),
    unknowns_total: Object.fromEntries(['mechanics', 'price_requests', 'feasibility_actions'].map(k => [k, rows.every(r => Number.isFinite(r.unknowns[k])) ? rows.reduce((s, r) => s + r.unknowns[k], 0) : null])),
    calculations_used: rows.every(r => Number.isFinite(r.calculations.used)) ? rows.reduce((s, r) => s + r.calculations.used, 0) : null,
    wall_minutes: Math.round(rows.reduce((s, r) => s + (r.wall_ms ?? 0), 0) / 600) / 100,
    // Separate counter for a craft/acquisition budget estimate; it never changes the budget criterion. Absent -> no field.
    ...(e => e ? { budget_estimate: e } : {})(countBudgetEstimates(rows.map(r => r.budget_estimate ?? null))),
    ...(e => e ? { craft_estimates: e } : {})(countCraftEstimates(rows.map(r => r.craft_estimates ?? null))),
    ...(e => e ? { price_classes: e } : {})(countPriceClasses(rows.map(r => r.price_classes ?? null))) };
}

// Informational strength warnings (scoreboard-strength.mjs): stored as sb.strength_warnings, compact copy in summary.
// Never a gate: valid/request_fit/certified and compare verdicts ignore it; baseline is optional.
export function withStrength(sb, dir, { baseline = null, ratio = DEFAULT_STRENGTH_RATIO, scope = 'fallback' } = {}) {
  sb.strength_warnings = strengthWarnings(sb, { dir, baseline, ratio, scope });
  sb.summary = { ...summarizeScoreboard(sb.rows), strength_warnings: compactStrength(sb.strength_warnings) };
  return sb;
}
// Options not given on the CLI fall back to what the stored run used.
const storedStrength = (sb, { baseline, ratio, scope } = {}) => ({ scope: scope ?? sb.strength_warnings?.seed_scope ?? 'fallback', baseline: baseline ?? (sb.strength_warnings?.baseline?.dir ? path.resolve(projectRoot, sb.strength_warnings.baseline.dir) : null), ratio: ratio ?? sb.strength_warnings?.ratio ?? DEFAULT_STRENGTH_RATIO });

// ---------- running ----------
export function runScoreboard({ out, tasks = SCOREBOARD_TASKS, only = null, policy = DEFAULT_POLICY, notify = () => {}, runWorkflow = workflow, fingerprint = runtimeFingerprint, gems = null, baseline = null, strengthRatio: ratio = DEFAULT_STRENGTH_RATIO, seedScope: scope = 'fallback' } = {}) {
  if (!out) throw Error('--out is required');
  strengthRatio(ratio); seedScope(scope);
  const dir = path.resolve(out), file = path.join(dir, 'scoreboard.json');
  const selected = only ? tasks.filter(t => only.includes(t.id)) : tasks;
  if (only && selected.length !== only.length) throw Error('Unknown task id; see scoreboard tasks');
  const header = { schema: SCOREBOARD_SCHEMA, task_set_sha256: taskSetDigest(tasks), policy, policy_sha256: digest(policy), budget_per_task: taskBudget(policy) };
  let sb = fs.existsSync(file) ? readJson(file) : null;
  if (sb && (sb.task_set_sha256 !== header.task_set_sha256 || sb.policy_sha256 !== header.policy_sha256)) throw Error('Existing scoreboard uses another task set or policy; use a new directory');
  const release = operationLock(projectRoot, process.env.POE_OPERATION_TOKEN), oldToken = process.env.POE_OPERATION_TOKEN;
  process.env.POE_OPERATION_TOKEN = release.token; // nested workflow calls inherit this lock
  try {
    const fp = fingerprint();
    if (sb && sb.fingerprint !== fp) throw Error('Code/data changed since this scoreboard started; resume only on the same version, otherwise use a new directory');
    sb ??= { ...header, fingerprint: fp, model: learningStatus().active?.id ?? null, cards_sha256: digest(readCards()), started_at: new Date().toISOString(), rows: [] };
    gems ??= loadGems();
    fs.mkdirSync(dir, { recursive: true }); atomicJson(file, sb);
    for (const task of selected) {
      if (sb.rows.some(r => r.task === task.id)) continue;
      const tdir = path.join(dir, 'tasks', task.id), rep = path.join(tdir, 'report.json');
      if (fs.existsSync(rep) && readJson(rep).status === 'running') fs.renameSync(tdir, `${tdir}.interrupted-${Date.now()}`);
      notify(`${task.id}: workflow`);
      const t0 = Date.now(); let report = null, error = null;
      if (fs.existsSync(rep)) report = readJson(rep);
      else try { report = runWorkflow({ request: requestFor(task, policy), out: tdir, generationCalcs: policy.generation_calcs, refinementCalcs: policy.refinement_calcs, generationLimit: policy.generation_limit, generationScreen: policy.generation_screen, generationSeed: policy.generation_seed, run: generate }); }
      catch (e) { error = e.message; try { report = readJson(rep); } catch {} }
      if (fingerprint() !== sb.fingerprint) throw Error('Code/data changed during scoreboard run');
      sb.rows.push(...withYardstick([scoreTask(task, report, tdir, { gems, policy, ms: Date.now() - t0, error })], { gems }));
      withStrength(sb, dir, { baseline, ratio, scope }); atomicJson(file, sb);
    }
    sb.complete = tasks.every(t => sb.rows.some(r => r.task === t.id));
    if (sb.complete) sb.finished_at ??= new Date().toISOString();
    sb.limits = ['PoB numbers are conditional calculations, not gameplay tests', 'Wall time depends on machine load', 'Prices: only frozen local evidence; unknown is never zero'];
    withStrength(sb, dir, { baseline, ratio, scope }); atomicJson(file, sb); return sb;
  } finally { if (oldToken == null) delete process.env.POE_OPERATION_TOKEN; else process.env.POE_OPERATION_TOKEN = oldToken; release(); }
}

// Re-score stored workflow reports with the current scorer (no engine runs). The run fingerprint stays the run's own;
// rescored_at records that the scoring changed after the run.
export function rescoreScoreboard(out, { tasks = SCOREBOARD_TASKS, gems = loadGems(), baseline = undefined, ratio = undefined, scope = undefined } = {}) {
  const dir = path.resolve(out), file = path.join(dir, 'scoreboard.json'), sb = readJson(file);
  sb.rows = sb.rows.map(row => { const task = tasks.find(t => t.id === row.task), tdir = path.join(dir, 'tasks', row.task); let report = null;
    try { report = readJson(path.join(tdir, 'report.json')); } catch {}
    return task ? scoreTask(task, report, tdir, { gems, policy: sb.policy, ms: row.wall_ms, error: row.error }) : row; });
  sb.rows = withYardstick(sb.rows, { gems });
  withStrength(sb, dir, storedStrength(sb, { baseline, ratio, scope })); sb.rescored_at = new Date().toISOString(); atomicJson(file, sb); return sb;
}

// ---------- comparing two stored runs ----------
export function compareScoreboards(a, b, thresholds = {}) {
  if (a.task_set_sha256 !== b.task_set_sha256) throw Error('Different task sets');
  if (a.policy_sha256 !== b.policy_sha256) throw Error('Different per-task policies (budgets)');
  const protocol = { budget_per_side: a.budget_per_task, thresholds: { ...DEFAULT_THRESHOLDS, constraints: ['request_fit'], ...thresholds } };
  const side = r => r ? { status: r.status === 'passed' ? 'passed' : r.status, metrics: r.metrics, constraints: r.constraints, calculations: r.calculations, error: r.error } : { status: 'not_evaluated', calculations: {} };
  const ids = [...new Set([...a.rows, ...b.rows].map(r => r.task))];
  const results = ids.map(id => { const x = a.rows.find(r => r.task === id), y = b.rows.find(r => r.task === id);
    return { task: id, tier: (x ?? y).tier, ...classifyPair(protocol, side(x), side(y)) }; });
  return { baseline: { fingerprint: a.fingerprint, started_at: a.started_at, complete: !!a.complete }, candidate: { fingerprint: b.fingerprint, started_at: b.started_at, complete: !!b.complete },
    same_code: a.fingerprint === b.fingerprint, ...summarizeComparison(protocol, results), tasks: results };
}

// ---------- CLI ----------
const compact = sb => ({ complete: !!sb.complete, fingerprint: sb.fingerprint, budget_per_task: sb.budget_per_task, summary: sb.summary,
  rows: sb.rows.map(r => ({ task: r.task, tier: r.tier, status: r.status, fit: tri(r.constraints.request_fit), boss_dps: r.metrics.boss_dps, ehp: r.metrics.ehp, max_hit: r.metrics.weakest_max_hit, mana: r.metrics.mana_sustain, calcs: r.calculations.used, strength: strengthStatus(sb.strength_warnings, r.task), vs_corpus: r.yardstick?.ratio ?? null, min: Math.round((r.wall_ms ?? 0) / 600) / 100, error: r.error })) });
export function scoreboardCommand(args) {
  const [op, ...rest] = args, { options, positional } = flags(rest, ['out', 'dir', 'tasks', 'generation-calcs', 'refinement-calcs', 'robustness-calcs', 'baseline', 'strength-ratio', 'seed-scope'], []);
  const strengthOpts = { baseline: options.baseline, ratio: options['strength-ratio'] != null ? strengthRatio(options['strength-ratio']) : undefined, scope: options['seed-scope'] != null ? seedScope(options['seed-scope']) : undefined };
  if (op === 'tasks') return { task_set_sha256: taskSetDigest(SCOREBOARD_TASKS), default_policy: DEFAULT_POLICY, budget_per_task: taskBudget(DEFAULT_POLICY), tasks: SCOREBOARD_TASKS.map(t => ({ id: t.id, tier: t.tier, kind: t.kind })) };
  if (op === 'run') {
    const problem = projectRootProblem(); if (problem) throw Error('scoreboard run refused: ' + problem);
    const policy = { ...DEFAULT_POLICY };
    for (const k of ['generation', 'refinement', 'robustness']) if (options[`${k}-calcs`] != null) policy[`${k}_calcs`] = Number(options[`${k}-calcs`]);
    if (![policy.generation_calcs, policy.refinement_calcs].every(n => Number.isInteger(n) && n >= 4) || !(Number.isInteger(policy.robustness_calcs) && policy.robustness_calcs >= 3)) throw Error('Stage limits: generation/refinement >= 4, robustness >= 3');
    return compact(runScoreboard({ out: options.out, policy, only: options.tasks ? options.tasks.split(',') : null, notify: m => process.stderr.write(m + '\n'), baseline: strengthOpts.baseline ?? null, strengthRatio: strengthOpts.ratio ?? DEFAULT_STRENGTH_RATIO, seedScope: strengthOpts.scope ?? 'fallback' }));
  }
  if (op === 'rescore') { if (!positional[0]) throw Error('scoreboard rescore <dir>'); return compact(rescoreScoreboard(positional[0], strengthOpts)); }
  if (op === 'show') { if (!positional[0]) throw Error('scoreboard show <dir>'); const sb = readJson(path.join(path.resolve(positional[0]), 'scoreboard.json')); return compact(withStrength(sb, positional[0], storedStrength(sb, strengthOpts))); }
  if (op === 'compare') { if (positional.length < 2) throw Error('scoreboard compare <baseline dir> <candidate dir>'); return compareScoreboards(...positional.slice(0, 2).map(d => readJson(path.join(path.resolve(d), 'scoreboard.json')))); }
  if (op === 'qa') {
    const problem = projectRootProblem();
    const qa = compactQa(qaScoreboard({ dir: options.dir ?? positional[0], out: options.out, only: options.tasks ? options.tasks.split(',') : null, fingerprint: runtimeFingerprint, strength: strengthOpts, notify: m => process.stderr.write(m + '\n') }));
    return problem ? { warning: problem, ...qa } : qa;
  }
  throw Error('Use scoreboard tasks|run|show|rescore|compare|qa');
}
export const scoreboardHelp = {
  'scoreboard tasks': 'Frozen neutral end-to-end tasks (validation/independent tiers) and the default per-task workflow policy',
  'scoreboard run --out <dir> [--tasks id,id] [--generation-calcs 600] [--refinement-calcs 24] [--robustness-calcs 30] [--baseline <old dir>] [--strength-ratio 0.25] [--seed-scope fallback|all]': 'Run design workflow on every task and score delivery (valid replay, request fit, metrics, unknowns, calculations, time) plus informational strength_warnings (delivered far below the best seed or the --baseline run; never a gate); resumable on the same code version; refused outside the project root; long CPU run under the operation lock, only with user consent',
  'scoreboard show <dir> [--baseline <old dir>] [--strength-ratio 0.25] [--seed-scope fallback|all]': 'Compact scorecard of a stored run; strength warnings recomputed read-only (no write)',
  'scoreboard rescore <dir> [--baseline <old dir>] [--strength-ratio 0.25] [--seed-scope fallback|all]': 'Re-score stored workflow reports with the current scorer (no engine runs); keeps the run fingerprint and records rescored_at',
  'scoreboard qa --dir <scoreboard dir> [--out <dir>] [--tasks id,id] [--baseline <old dir>] [--strength-ratio 0.25] [--seed-scope fallback|all]': `Artifact QA of delivered prototypes: share export/import round trip, fresh replay without cache, state key/main skill, ASCII Notes, RU guide, support evidence; classifies ready/conditional/no_delivery (qa_failed/unverified otherwise). Metered: ${QA_CALLS_PER_TASK} engine calls per delivered task; a run stopped by the limit is partial, not pass. Strength warnings are informational (no effect on qa/classification). Writes <out or dir/qa>/qa.json; run from the project root`,
  'scoreboard compare <baseline dir> <candidate dir>': 'Verdict between two stored runs of the same task set and policy (any regression blocks; improvement needs independent tasks)'
};
