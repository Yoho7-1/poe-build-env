import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { currentCalculationControl } from '../scripts/calculation-control.mjs';
import { qaScoreboard, classify, guideCheck, countBudgetEstimates, budgetEstimate, craftEstimates } from '../scripts/scoreboard-qa.mjs';
import { projectRootProblem, summarizeScoreboard, scoreTask, SCOREBOARD_TASKS } from '../scripts/scoreboard.mjs';
import { projectRoot } from '../scripts/workspace.mjs';
import { priceCraftRequests, craftPricingOptions, clearCraftPriceCache } from '../scripts/rare-craft-price.mjs';
import { craftBudgetReport } from '../scripts/price-finalize.mjs';
import { craftEstimateCounts } from '../scripts/design-workflow.mjs';

const metrics = { boss_dps: 1000, ehp: 2000, life: 3000, mana_sustain: 5 };
const supports = [{ name: 'Spell Echo' }];
const guideText = 'Boss 1000 EHP 2000 Life 3000 Mana 5 Spell Echo sustained';

function fixture({ guide = guideText, notes = 'ASCII notes' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-qa-'));
  const rows = [{ task: 'a', certified: false, constraints: { request_fit: true } }, { task: 'b', certified: false, constraints: { request_fit: null } }];
  fs.writeFileSync(path.join(dir, 'scoreboard.json'), JSON.stringify({ fingerprint: 'fp', complete: true, rows }));
  const a = path.join(dir, 'tasks', 'a'), b = path.join(dir, 'tasks', 'b', 'generation');
  fs.mkdirSync(a, { recursive: true }); fs.mkdirSync(b, { recursive: true });
  fs.writeFileSync(path.join(a, 'report.json'), JSON.stringify({ prototype: 'prototype.xml', metrics }));
  fs.writeFileSync(path.join(a, 'prototype.xml'), `<PathOfBuilding><Notes>${notes}</Notes></PathOfBuilding>`);
  fs.writeFileSync(path.join(a, 'prototype-state.json'), JSON.stringify({ key: 'k1', scenario: { name: 'sustained' }, validation: { valid: true, applied_supports: supports }, checks: { items: { author_unparsed: 0 } } }));
  fs.writeFileSync(path.join(a, 'final-support-evidence.json'), JSON.stringify({ status: 'recorded', policy: 'shadow', baseline: { calculation_id: 'c1', main_skill: { id: 'Fireball' } },
    probes: [{ name: 'Spell Echo', status: 'damage_positive_utility_unknown' }, { name: 'Momentum', status: 'damage_non_positive' }], strong_supports: 'unknown' }));
  fs.writeFileSync(path.join(a, 'guide-RU.md'), guide);
  fs.writeFileSync(path.join(dir, 'tasks', 'b', 'report.json'), JSON.stringify({ prototype: null }));
  fs.writeFileSync(path.join(b, 'report.json'), JSON.stringify({ prototypes: [{ id: 'p0', status: 'rejected', failures: [{ code: 'requirements', detail: 'x' }] }] }));
  return dir;
}
// Every fake engine call is metered like runPob.
const call = () => currentCalculationControl()?.reserve([{}]);
const engine = (over = {}) => ({
  decodeBuild: bytes => { const xml = bytes.toString(); return { root: { Notes: xml.match(/<Notes>(.*)<\/Notes>/)?.[1] ?? '' } }; },
  exportCode: () => { call(); call(); return { code: 'CODE', normalized_by_pob: false, round_trip: { ok: true, bytes_equal: true, engine: { compared_stats: 800, mismatches: [] } } }; },
  importCode: (code, { saveXml }) => { call(); call(); call(); fs.writeFileSync(saveXml, '<x/>'); return { import: { round_trip: { ok: true, compared_stats: 800, mismatches: [] } } }; },
  runPob: ({ noCache }) => { call(); assert.equal(noCache, true); return { main_skill: { id: 'Fireball' }, engine_warnings: [] }; },
  replayDifferences: () => [],
  calculatedState: () => ({ key: 'k1', validation: { valid: true } }),
  expectedRun: id => id === 'c1' ? { output: { X: 1 } } : null,
  ...over });
const run = (dir, opts = {}) => qaScoreboard({ dir, lock: () => () => {}, ...opts, engine: engine(opts.engine) });

test('scoreboard qa: verified delivered prototype is conditional, undelivered task is no_delivery, calls metered', () => {
  const qa = run(fixture());
  const [a, b] = qa.rows;
  assert.equal(a.qa, 'pass'); assert.equal(a.classification, 'conditional');
  assert.equal(b.classification, 'no_delivery'); assert.equal(b.reasons[0].failures[0].code, 'requirements');
  assert.deepEqual(qa.summary.calculations, { used: 6, limit: 6, per_task: 6, stopped: null });
  assert.equal(qa.summary.verdict, 'pass'); assert.equal(qa.summary.support.probes, 2);
  assert.deepEqual(qa.summary.support.non_positive, ['a:Momentum:damage_non_positive']);
  assert.equal(qa.summary.budget_estimate, undefined);
});

test('scoreboard qa: strength warnings are informational and never change qa or classification', () => {
  const dir = fixture(), a = path.join(dir, 'tasks', 'a');
  fs.mkdirSync(path.join(a, 'generation'), { recursive: true });
  fs.writeFileSync(path.join(a, 'report.json'), JSON.stringify({ prototype: 'prototype.xml', metrics, coverage: { replay: { state_file: 'x/fb.xml.state.json' } } }));
  fs.writeFileSync(path.join(a, 'generation', 'report.json'), JSON.stringify({ prototypes: [{ id: 'fb', origin: 'scratch', status: 'passed' },
    { id: 'fb--seed', origin: 'corpus_seed', status: 'rejected', metrics: { boss_dps: 1e6, ehp: 2500 } }] }));
  const sb = JSON.parse(fs.readFileSync(path.join(dir, 'scoreboard.json')));
  sb.rows[0].metrics = metrics; fs.writeFileSync(path.join(dir, 'scoreboard.json'), JSON.stringify(sb));
  const qa = run(dir);
  assert.equal(qa.rows[0].qa, 'pass'); assert.equal(qa.rows[0].classification, 'conditional'); assert.equal(qa.summary.verdict, 'pass');
  assert.equal(qa.rows[0].strength.status, 'warning'); assert.deepEqual(qa.rows[0].strength.warnings, ['a:seed:boss_dps 1000 < 1000000 (fb--seed, rejected)']);
  assert.equal(qa.summary.strength_warnings.tasks_with_warning, 1); assert.equal(qa.summary.strength_warnings.informational, true);
  assert.equal(qa.strength.ratio, 0.25);
  assert.throws(() => run(dir, { strength: { ratio: 3 } }));
});

test('scoreboard qa: the call limit makes the run partial, never pass', () => {
  const qa = run(fixture(), { perTask: 4 });
  assert.equal(qa.rows[0].checks.share_round_trip.status, 'pass');
  assert.equal(qa.rows[0].checks.import_round_trip.status, 'not_checked');
  assert.equal(qa.rows[0].classification, 'unverified');
  assert.equal(qa.summary.complete, false); assert.equal(qa.summary.verdict, 'partial');
  assert.equal(qa.summary.calculations.stopped, 'calculation_limit');
});

test('scoreboard qa: broken guide or non-ASCII notes fail; missing expected run stays unknown', () => {
  assert.equal(run(fixture({ guide: 'Boss NaN' })).rows[0].classification, 'qa_failed');
  assert.equal(run(fixture({ notes: 'Заметки' })).rows[0].checks.notes_ascii.status, 'fail');
  const unknown = run(fixture(), { engine: { expectedRun: () => null } });
  assert.equal(unknown.rows[0].checks.fresh_replay.status, 'unknown');
  assert.equal(unknown.rows[0].classification, 'unverified'); assert.equal(unknown.summary.verdict, 'unknown');
  const wrongSkill = run(fixture(), { engine: { runPob: () => { call(); return { main_skill: { id: 'Other' } }; } } });
  assert.equal(wrongSkill.rows[0].checks.identity.status, 'fail');
});

test('scoreboard qa: classification and guide helpers', () => {
  assert.equal(classify({ delivered: true, qa: 'pass', request_fit: true, certified: true }), 'ready');
  assert.equal(classify({ delivered: true, qa: 'pass', request_fit: null, certified: true }), 'conditional');
  assert.equal(guideCheck(guideText, { report: { metrics }, saved: { scenario: { name: 'sustained' } }, support: null }).status, 'unknown');
});

test('scoreboard: refuses to run outside the project root', () => {
  assert.equal(projectRootProblem(projectRoot), null);
  assert.match(projectRootProblem(path.join(projectRoot, 'poe-db')), /not the project root/);
});

test('scoreboard: budget estimate is counted apart from the budget criterion', () => {
  assert.equal(countBudgetEstimates([null, null]), null);
  assert.equal(budgetEstimate({ budget: { craft_estimate: { verdict: 'estimated_within_budget' } } }), 'estimated_within_budget');
  assert.equal(budgetEstimate({ craft_budget: { status: 'estimated_over_budget' } }), 'estimated_over_budget');
  assert.equal(budgetEstimate({ craft_budget: { status: 'omitted' } }), null);
  const t = SCOREBOARD_TASKS.find(t => t.id === 'saboteur-explosive-trap');
  const gems = new Map([['trap', { name: 'Explosive Trap', is_support: false, types: ['Spell', 'Trap', 'Damage'], tags: [] }]]);
  const r = { request: t.request, prototype: 'p.xml', coverage: { replay: { valid: true } }, build: { ascendancy: 'Saboteur', main_gems: [{ name: 'Explosive Trap' }] }, metrics: {},
    prototype_gate: { unknown_checks: [], failed_checks: [] }, budget: { status: 'unconfirmed', craft_estimate: { verdict: 'estimated_within_budget' } } };
  const row = scoreTask(t, r, '.', { gems });
  assert.equal(row.constraints.request_fit, null);
  assert.equal(row.criteria.find(c => c.name === 'budget').status, 'unknown');
  const s = summarizeScoreboard([row]);
  assert.equal(s.budget_estimate.estimated_within_budget, 1);
  assert.equal(summarizeScoreboard([{ ...row, budget_estimate: null }]).budget_estimate, undefined);
});

// Field names: the scorer reads exactly what workflow/finalize write (craftBudgetReport -> report.craft_budget,
// craftEstimateCounts -> report.craft_estimates), not hand-made shapes.
test('scoreboard: craft budget and per-rare craft counters read the fields workflow writes', () => {
  clearCraftPriceCache();
  const acq = { schema: 'poe-rare-acquisition/1' };
  const doc = { schema: 'poe-quote-requests/2', requests: [{ id: 'item:Belt', variant: 'a'.repeat(64), acquisition: acq }, { id: 'item:Gloves', variant: 'b'.repeat(64), acquisition: acq }] };
  const estimates = [{ status: 'estimated', cost_class: 'craft_estimated', reason: null, best_route: 'alch_chaos', total: { low: 10, high: 20, complete: true, lower_bound_only_for: [] } },
    { status: 'not_estimable', cost_class: 'unknown', reason: 'implicit_outside_route' }];
  let i = 0;
  const request = { acquisition_mode: 'craft', craft_pricing: { routes: 'basic' } };
  const qr = priceCraftRequests(doc, { options: craftPricingOptions(request), prices: { key: 'scoreboard-fields' }, price: () => estimates[i++] });
  const ids = doc.requests.map(r => r.id);
  const ledger = list => ({ exact_chaos: { low: 0, high: 0 }, estimated_chaos: { low: 0, high: 0 }, feasibility: { status: 'pass' },
    components: doc.requests.filter(r => list.includes(r.id)).map(r => ({ id: r.id, variant: r.variant })), unknown: list.map(id => ({ id, reasons: ['variant_quote_missing'] })) });
  const within = craftBudgetReport(qr, ledger(['item:Belt']), { request, budgetChaos: 300 });
  const unknown = craftBudgetReport(qr, ledger(ids), { request, budgetChaos: 300 });
  const counts = craftEstimateCounts(qr);
  assert.equal(within.status, 'estimated_within_budget'); assert.equal(unknown.status, 'unknown');
  assert.equal(budgetEstimate({ craft_budget: within }), 'estimated_within_budget');
  assert.equal(budgetEstimate({ craft_budget: unknown }), 'unknown');
  assert.equal(budgetEstimate({ craft_budget: craftBudgetReport(doc, ledger(ids), {}) }), null);
  assert.deepEqual(craftEstimates({ craft_estimates: counts }), { status: 'counted', rares: 2, estimated: 1, complete: 1, unknown: 1, unknown_with_reason: 1, unknown_without_reason: 0, by_reason: { implicit_outside_route: 1 } });
  assert.equal(craftEstimates({ craft_estimates: { status: 'omitted', reason: 'craft_pricing_not_requested' } }).status, 'omitted');
  assert.equal(craftEstimates({}), null);
  const t = SCOREBOARD_TASKS.find(t => t.id === 'saboteur-explosive-trap');
  const gems = new Map([['trap', { name: 'Explosive Trap', is_support: false, types: ['Spell', 'Trap', 'Damage'], tags: [] }]]);
  const base = { request: t.request, prototype: 'p.xml', coverage: { replay: { valid: true } }, build: { ascendancy: 'Saboteur', main_gems: [{ name: 'Explosive Trap' }] }, metrics: {},
    prototype_gate: { unknown_checks: [], failed_checks: [] }, budget: { status: 'unconfirmed' } };
  const rows = [scoreTask(t, { ...base, craft_budget: within, craft_estimates: counts }, '.', { gems }), scoreTask(t, { ...base, craft_budget: unknown, craft_estimates: counts }, '.', { gems }),
    scoreTask(t, { ...base, craft_budget: { status: 'omitted' }, craft_estimates: { status: 'omitted', reason: 'craft_pricing_not_requested' } }, '.', { gems })];
  // The estimate never changes the budget criterion (it still needs dated quotes).
  for (const r of rows) assert.equal(r.criteria.find(c => c.name === 'budget').status, 'unknown');
  const s = summarizeScoreboard(rows);
  assert.equal(s.budget_estimate.estimated_within_budget, 1); assert.equal(s.budget_estimate.other, 1); assert.equal(s.budget_estimate.absent, 1); assert.equal(s.budget_estimate.budget_by_craft_estimate, 1);
  assert.equal(s.craft_estimates.tasks_counted, 2); assert.equal(s.craft_estimates.tasks_omitted, 1); assert.equal(s.craft_estimates.absent, 0);
  assert.equal(s.craft_estimates.rares, 4); assert.equal(s.craft_estimates.rares_with_craft_estimate, 2); assert.equal(s.craft_estimates.rares_unknown_with_reason, 2);
  assert.deepEqual(s.craft_estimates.by_reason, { implicit_outside_route: 2 });
  assert.equal(summarizeScoreboard([{ ...rows[0], craft_estimates: null }]).craft_estimates, undefined);
  clearCraftPriceCache();
});

test('price classes keep confirmed classes apart and split budget blockers', async () => {
  const { priceClasses, countPriceClasses } = await import('../scripts/scoreboard-qa.mjs');
  const report = { budget: { components: [{ cost_class: 'exact' }, { cost_class: 'market_snapshot_confirmed' }, { cost_class: 'craft_upper_bound_confirmed' }, { cost_class: 'unknown' }] } };
  const quotes = { requests: [{ kind: 'item', acquisition: { schema: 'poe-rare-acquisition/1' } }, { kind: 'tree_transformation' }, { kind: 'item', description: 'Rarity: MAGIC\nQuicksilver Flask' }, { kind: 'gem', description: 'Empower 4/20' }] };
  const p = priceClasses(report, quotes);
  assert.equal(p.by_class.market_snapshot_confirmed, 1); assert.equal(p.by_class.craft_upper_bound_confirmed, 1); assert.equal(p.relies_on_craft_estimates, true);
  assert.deepEqual(p.budget_blockers, { rare_or_tree: 2, flask_or_magic: 1, no_line_or_ambiguous: 1 });
  assert.equal(priceClasses({}, quotes), null);
  const c = countPriceClasses([p, null, p]); assert.equal(c.tasks_counted, 2); assert.equal(c.absent, 1); assert.equal(c.budget_blockers.rare_or_tree, 4); assert.equal(c.tasks_relying_on_craft_estimates, 2);
});
