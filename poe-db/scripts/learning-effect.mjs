// Roadmap 7a: does the learned model change what the generator delivers? A paired comparison on the search-compare
// protocol (declareComparison/runComparison): the same frozen tasks and the same logical PoB budget per side, the
// delivery path of the scoreboard (design workflow with its policy: seed both, joint search as delivered), side A
// without the model's influence, side B with the active model. Tasks: the scoreboard set plus held-out corpus
// families; a task whose family (Ascendancy|skill) was in the model's training data is never independent evidence.
// The verdict is summarizeComparison: improved only on enough independent tasks without regressions, otherwise
// unchanged / regression / inconclusive. Long run: only on frozen code and with the user's consent.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { projectRoot, atomicJson, readJson, flags } from './workspace.mjs';
import { declareComparison, runComparison, searchCompareCommand, DEFAULT_THRESHOLDS } from './search-compare.mjs';
import { runtimeFingerprint, learningStatus, versionFile, readVersion, criticalBuildWarnings } from './learning.mjs';
import { readCards } from './corpus-learn.mjs';
import { operationLock } from './operation-lock.mjs';

const digest = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Side environments. order-off keeps the selected model for corpus norms and turns off only its probe ordering in
// the generator (model-order.mjs); none removes the model entirely, which also widens corpus norms to every card
// (held-out ones included), so it confounds the model with the norm data.
export const SIDES = Object.freeze({
  'order-off': { env: model => ({ POE_LEARNING_MODEL: versionFile(model), POE_LEARNING_ORDER: 'off' }), note: 'active model for norms, generator probe order without the model' },
  'model-none': { env: () => ({ POE_LEARNING_MODEL: 'none', POE_LEARNING_ORDER: undefined }), note: 'no model at all; corpus norms from every card (confounded)' },
  'model-active': { env: model => ({ POE_LEARNING_MODEL: versionFile(model), POE_LEARNING_ORDER: undefined }), note: 'active model as delivered' }
});
export const EFFECT_DEFAULTS = Object.freeze({ baseline: 'order-off', candidate: 'model-active', heldout: 6, seed: '7a-20261209',
  // request_fit/mana from the scoreboard row; null is unknown, never a pass.
  thresholds: { constraints: ['request_fit', 'mana_sustained'] } });

const family = (ascendancy, skill) => `${ascendancy}|${skill ?? '*'}`;
const baseRequest = (ascendancy, skill) => ({ schema: 'poe-design-request/1', classes: [{ ascendancy }], skill, themes: [], avoid_themes: [], level: 95, map_tier: 16,
  assumptions: ['Neutral 7a model-effect task (held-out corpus family); no personal profile'] });

// Held-out families: distinct Ascendancy|skill pairs of held-out corpus cards without critical PoB warnings, whose
// skill is a known active non-Vaal gem and which are not scoreboard families; families absent from the model's
// training come first (they can be independent evidence), then a stable seeded order. Skipped ones are listed.
export function heldoutTasks({ cards, gems, exclude = new Set(), trained = new Set(), count = EFFECT_DEFAULTS.heldout, seed = EFFECT_DEFAULTS.seed }) {
  const known = new Set([...gems.values()].filter(g => !g.is_support).map(g => g.name));
  const seen = new Map(), skipped = [];
  for (const c of cards) {
    const a = c.features?.ascendancy, s = c.features?.main_skill, f = family(a, s);
    if (!a || a === 'None' || !s) { skipped.push({ card: c.signature ?? null, reason: 'no ascendancy or main skill' }); continue; }
    if (criticalBuildWarnings(c.quality?.engine_warnings).length) { skipped.push({ family: f, reason: 'critical PoB warning in the source build' }); continue; }
    if (!known.has(s)) { skipped.push({ family: f, reason: 'main skill is not a known active gem' }); continue; }
    if (/^Vaal /.test(s)) { skipped.push({ family: f, reason: 'Vaal skill as main skill' }); continue; }
    if (exclude.has(f) || seen.has(f)) continue;
    seen.set(f, { ascendancy: a, skill: s, card_signature: c.signature ?? null });
  }
  const ordered = [...seen.entries()].sort((x, y) => (trained.has(x[0]) - trained.has(y[0])) || digest(seed + '|' + x[0]).localeCompare(digest(seed + '|' + y[0])));
  return { tasks: ordered.slice(0, count).map(([f, v]) => ({ id: 'heldout-' + f.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase(), tier: 'independent', signature: f,
    kind: 'held-out corpus family', card_signature: v.card_signature, request: baseRequest(v.ascendancy, v.skill) })), available: seen.size, skipped };
}

// Families the model was trained on (Ascendancy|skill of its training cards). An independent task of such a family is
// moved to validation: the model may have seen it, so it cannot count as independent evidence.
export function trainingFamilies(model, cards) {
  const hashes = new Set(model.training_hashes ?? []);
  return new Set(cards.filter(c => hashes.has(c.identity?.pob_sha256)).map(c => family(c.features?.ascendancy, c.features?.main_skill)));
}
export function assignTiers(tasks, trained) {
  return tasks.map(t => t.tier === 'independent' && trained.has(t.signature) ? { ...t, tier: 'validation', tier_reason: 'family in model training data' } : t);
}

// Freeze the 7a protocol: tasks, sides, budget (scoreboard policy total per task) and inputs.
export async function planEffect({ policy = null, heldout = EFFECT_DEFAULTS.heldout, seed = EFFECT_DEFAULTS.seed, baseline = EFFECT_DEFAULTS.baseline, candidate = EFFECT_DEFAULTS.candidate,
  only = null, root = projectRoot, fingerprint = runtimeFingerprint } = {}) {
  const { SCOREBOARD_TASKS, DEFAULT_POLICY } = await import('./scoreboard.mjs');
  const { loadGems } = await import('./design-generate.mjs');
  for (const s of [baseline, candidate]) if (!SIDES[s]) throw Error(`Unknown side ${s}; use ${Object.keys(SIDES).join('|')}`);
  if (baseline === candidate) throw Error('Two distinct sides are required');
  const model = learningStatus(root).active?.id;
  if (!model) throw Error('No active learning model');
  const version = readVersion(model, root);
  const p = { ...DEFAULT_POLICY, ...(policy ?? {}) };
  const corpus = readCards(), held = readCards(path.join(root, 'research/lab/corpus/heldout/cards'));
  const board = SCOREBOARD_TASKS.map(t => ({ id: t.id, tier: t.tier, signature: t.signature, kind: t.kind, request: t.request }));
  const trained = trainingFamilies(version, corpus);
  const h = heldoutTasks({ cards: held, gems: loadGems(), exclude: new Set(board.map(t => t.signature)), trained, count: heldout, seed });
  let tasks = assignTiers([...board, ...h.tasks], trained);
  if (only) { tasks = tasks.filter(t => only.includes(t.id)); if (tasks.length !== only.length) throw Error('Unknown task id in --only'); }
  const budget = p.generation_calcs + p.refinement_calcs + p.robustness_calcs;
  const protocol = declareComparison({ name: 'learning-effect-7a', budget, tasks, fingerprint: fingerprint(),
    thresholds: { ...DEFAULT_THRESHOLDS, ...EFFECT_DEFAULTS.thresholds },
    baseline: { id: baseline, version: { side: baseline, note: SIDES[baseline].note } }, candidate: { id: candidate, version: { side: candidate, note: SIDES[candidate].note } },
    inputs: { model_id: model, model_sha256: version.model_sha256, policy: p, heldout_seed: seed, heldout_available: h.available, heldout_skipped: h.skipped.length,
      corpus_cards_sha256: digest(corpus.map(c => c.identity?.pob_sha256 ?? null)), heldout_cards_sha256: digest(held.map(c => c.identity?.pob_sha256 ?? null)) } });
  return { protocol, policy: p, model, task_meta: Object.fromEntries(tasks.map(t => [t.id, { kind: t.kind ?? null, tier_reason: t.tier_reason ?? null }])), skipped: h.skipped };
}

// Pair row of one side from a one-task scoreboard (the scoreboard workflow is the delivery path).
export function sideResult(row) {
  if (!row) return { status: 'not_evaluated', error: 'no scoreboard row' };
  const m = row.metrics ?? {};
  return { status: row.status, error: row.error ?? null, metrics: m,
    constraints: { request_fit: row.constraints?.request_fit ?? null, mana_sustained: Number.isFinite(m.mana_sustain) ? m.mana_sustain >= 0 : null },
    calculations: { budget: row.calculations?.budget ?? null, used: row.calculations?.used ?? null }, certified: row.certified === true, workflow_status: row.workflow_status ?? null };
}
function withEnv(env, work) {
  const saved = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
  for (const [k, v] of Object.entries(env)) if (v == null) delete process.env[k]; else process.env[k] = v;
  try { return work(); } finally { for (const [k, v] of Object.entries(saved)) if (v == null) delete process.env[k]; else process.env[k] = v; }
}

// Run both sides on every task in a new directory. Each side of each task is a one-task scoreboard run.
export async function runEffect({ out, notify = () => {}, runScoreboard = null, fingerprint = runtimeFingerprint, lock = operationLock, ...plan } = {}) {
  if (!out) throw Error('--out <new dir> is required');
  const dir = path.resolve(out);
  if (fs.existsSync(path.join(dir, 'comparison.json'))) throw Error('Output already contains a comparison; use a new directory');
  const planned = await planEffect({ ...plan, fingerprint });
  const sb = await import('./scoreboard.mjs');
  const run = runScoreboard ?? sb.runScoreboard;
  const release = lock(projectRoot, process.env.POE_OPERATION_TOKEN), oldToken = process.env.POE_OPERATION_TOKEN;
  process.env.POE_OPERATION_TOKEN = release.token;
  const started = Date.now(), timing = {};
  try {
    fs.mkdirSync(dir, { recursive: true });
    atomicJson(path.join(dir, 'plan.json'), { model: planned.model, policy: planned.policy, task_meta: planned.task_meta, skipped_heldout: planned.skipped, sides: Object.fromEntries(Object.entries(SIDES).map(([k, v]) => [k, v.note])) });
    const report = runComparison(planned.protocol, { out: dir, notify, fingerprint, runSide: (side, task) => withEnv(SIDES[side].env(planned.model), () => {
      const t0 = Date.now();
      const board = run({ out: path.join(dir, 'sides', task.id, side), tasks: [{ id: task.id, tier: task.tier, signature: task.signature, kind: planned.task_meta[task.id]?.kind ?? null, request: task.request }], policy: planned.policy, notify, fingerprint });
      (timing[task.id] ??= {})[side] = Date.now() - t0;
      return sideResult(board.rows?.[0]);
    }) });
    report.timing = { wall_ms: Date.now() - started, per_task_side_ms: timing };
    report.plan = { model: planned.model, task_meta: planned.task_meta };
    atomicJson(path.join(dir, 'comparison.json'), report);
    return report;
  } finally { if (oldToken == null) delete process.env.POE_OPERATION_TOKEN; else process.env.POE_OPERATION_TOKEN = oldToken; release(); }
}

const parsePolicy = s => { if (!s) return null; const [g, r, rb] = String(s).split(',').map(Number); if (![g, r, rb].every(n => Number.isInteger(n) && n >= 0)) throw Error('--calcs G,R,RB (generation, refinement, robustness)'); return { generation_calcs: g, refinement_calcs: r, robustness_calcs: rb }; };
export async function learningEffectCommand(args) {
  const { positional, options } = flags(args, ['out', 'only', 'heldout', 'seed', 'baseline', 'candidate', 'calcs'], []);
  const [op, dir] = positional;
  const plan = { policy: parsePolicy(options.calcs), heldout: options.heldout != null ? Number(options.heldout) : undefined, seed: options.seed, baseline: options.baseline, candidate: options.candidate,
    only: options.only ? String(options.only).split(',') : null };
  for (const k of Object.keys(plan)) if (plan[k] === undefined) delete plan[k];
  if (op === 'plan') { const p = await planEffect(plan); return { protocol_sha256: p.protocol.protocol_sha256, model: p.model, budget_per_side: p.protocol.budget_per_side, sides: p.protocol.sides,
    tasks: p.protocol.tasks.map(t => ({ id: t.id, tier: t.tier, signature: t.signature, tier_reason: p.task_meta[t.id]?.tier_reason ?? undefined })), skipped_heldout: p.skipped.length,
    estimate: { workflows: p.protocol.tasks.length * 2, calculations: p.protocol.tasks.length * 2 * p.protocol.budget_per_side } }; }
  if (op === 'run') { const r = await runEffect({ out: options.out, notify: m => process.stderr.write(m + '\n'), ...plan }); return { verdict: r.summary.verdict, keep_baseline: r.summary.keep_baseline, reasons: r.summary.reasons, by_tier: r.summary.by_tier, wall_minutes: Math.round(r.timing.wall_ms / 600) / 100, out: options.out, next: 'learning effect summary ' + options.out }; }
  if (op === 'summary' || op === 'verify') return searchCompareCommand([op, dir]);
  throw Error('Use learning effect plan|run --out <new dir>|summary <dir> [--only id,id] [--heldout N] [--calcs G,R,RB] [--baseline order-off|model-none] [--candidate model-active]');
}
export const learningEffectHelp = { 'learning effect plan|run --out <new dir>|summary <dir> [--only ids] [--heldout N] [--calcs G,R,RB] [--baseline order-off|model-none]':
  '7a: generator with the active model vs without its probe ordering (or without any model) on the scoreboard delivery path, equal PoB budget per side, scoreboard tasks plus held-out families, tiers and inconclusive; run is long (2 workflows per task) and needs frozen code and user consent' };
