import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { POLICY, LEGACY_POLICY_V3, policyRules, decideUpdate, scoreModel, pairedByKind, signTestP, compareGeneratorReports, selectValidationComponents, componentStratum,
  generatorRun, evaluationTrigger, ensureBaseline, snapshotModel, codeFingerprint, evaluateCandidate } from '../scripts/learning.mjs';
import { mapLimit, ablationBudget } from '../scripts/learning-jobs.mjs';
import { atomicJson } from '../scripts/workspace.mjs';
import { qualitySuiteHash, QUALITY_CASES } from '../scripts/model-quality.mjs';

const quality = { passed: true, tests_sha256: qualitySuiteHash(), checks: Object.fromEntries(QUALITY_CASES.map(k => [k, true])) };
const pairs = (status = 'same') => ({ quality, pairs: POLICY.generator_ascendancies.map(ascendancy => ({ ascendancy, status })) });
const tiers = ['core', 'major', 'minor', 'negligible', 'removal_improves'];
// Fixture validation: 10 builds x 5 kinds x 3 components; baseline right on 2 of 3 components of every kind.
function fixtureCases(candidate) {
  const cases = [];
  for (let b = 0; b < 10; b++) {
    const rows = [], predictions = { baseline: {}, candidate: {} };
    for (const kind of ['supports', 'skills', 'items', 'tree', 'config']) for (let i = 0; i < 3; i++) {
      const id = `${kind}:${b}:${i}`, truth = tiers[(b + i) % 5], wrong = tiers[(b + i + 1) % 5];
      rows.push({ id, kind, label: id, tier: truth });
      predictions.baseline[id] = i < 2 ? truth : wrong;
      predictions.candidate[id] = candidate({ kind, b, i, truth, wrong, base: predictions.baseline[id] });
    }
    cases.push({ file: `b${b}.xml`, rows, predictions });
  }
  return cases;
}
const validationOf = cases => ({ baseline: scoreModel(null, cases, { side: 'baseline' }), candidate: scoreModel(null, cases, { side: 'candidate' }), paired: pairedByKind(cases) });

test('policy schema 4 is versioned; stored schema-3 reports keep their rules', () => {
  assert.equal(POLICY.schema, 4);
  assert.equal(policyRules(undefined).max_kind_regression, 0);
  assert.equal(policyRules({ ...LEGACY_POLICY_V3 }).kind_regression, undefined);
  assert.equal(policyRules(POLICY).kind_regression.method, 'paired_sign_test');
  assert.equal(POLICY.generator_protocol.seed, 'both'); assert.equal(POLICY.generator_protocol.joint_search, true);
});

test('invariants on fixtures: identical model unchanged, degraded model rejected, improved model accepted', () => {
  const same = validationOf(fixtureCases(x => x.base));
  assert.equal(decideUpdate(same, pairs()).decision, 'unchanged');
  const degraded = validationOf(fixtureCases(x => x.wrong));
  const d = decideUpdate(degraded, pairs());
  assert.equal(d.decision, 'rejected'); assert(d.reasons.some(r => /Снизилась точность для tree/.test(r)));
  const improved = validationOf(fixtureCases(x => x.truth));
  assert.equal(decideUpdate(improved, pairs()).decision, 'accepted');
  assert.equal(decideUpdate(improved, pairs('regressed')).decision, 'rejected');
});

test('paired per-kind rule tolerates one-component noise at small n but legacy schema 3 does not', () => {
  // config: candidate loses exactly one component (as in rejected evaluations of 25.11), wins two elsewhere.
  const cases = fixtureCases(x => x.kind === 'config' && x.b === 0 && x.i === 0 ? x.wrong : x.kind === 'items' && x.b < 2 && x.i === 2 ? x.truth : x.base);
  const v = validationOf(cases);
  assert.deepEqual(v.paired.config, { n: 30, baseline_only: 1, candidate_only: 0 });
  assert.equal(decideUpdate(v, pairs()).decision, 'accepted');
  assert.equal(decideUpdate(v, pairs(), policyRules(LEGACY_POLICY_V3)).decision, 'rejected');
  assert.equal(signTestP(0, 0), 1); assert.equal(signTestP(1, 0), 0.5); assert(Math.abs(signTestP(5, 0) - 1 / 32) < 1e-12); assert(signTestP(3, 3) > 0.5);
});

test('generator constraints are symmetric: shared failure is no regression and no improvement; new failure regresses', () => {
  const make = m => ({ prototypes: [{ status: 'passed', metrics: { boss_dps: 100, weakest_max_hit: 100, ehp: 100, mana_sustain: 10, resists: { fire: 75, cold: 75, lightning: 75 }, ...m } }], calculations: { used: 400 } });
  const lowFire = { resists: { fire: 60, cold: 75, lightning: 75 } };
  const shared = compareGeneratorReports('Elementalist', make(lowFire), make({ ...lowFire, boss_dps: 150 }));
  assert.equal(shared.status, 'same'); assert.deepEqual(shared.shared_failures, ['fire_resist']);
  assert.equal(compareGeneratorReports('Elementalist', make(lowFire), make({ ...lowFire, ehp: 90 })).status, 'regressed');
  assert.equal(compareGeneratorReports('Elementalist', make({}), make(lowFire)).status, 'regressed');
  assert.equal(compareGeneratorReports('Elementalist', make({ mana_sustain: -1 }), make({})).status, 'same');
  assert.equal(compareGeneratorReports('Elementalist', make({ mana_sustain: -1 }), make({ mana_sustain: -2, boss_dps: 200 })).status, 'same');
  assert.equal(compareGeneratorReports('Elementalist', make({ ehp: null }), make({ ehp: null })).status, 'unknown');
  assert.equal(compareGeneratorReports('Elementalist', make({}), make({ boss_dps: 102 })).status, 'improved');
});

test('validation components: stratified, seeded, order-independent, covers every stratum before repeating', () => {
  const comps = [
    ...['keystone', 'notable', 'notable', 'notable', 'notable', 'mastery'].map((type, i) => ({ id: `node:${i}`, kind: 'tree', target: { type } })),
    { id: 'node:9', kind: 'tree', target: { type: 'notable', ascendancy: 'Elementalist' } },
    ...['UNIQUE', 'RARE', 'RARE', 'RARE', 'MAGIC'].map((rarity, i) => ({ id: `item:${i}`, kind: 'items', target: { rarity } })),
    ...[1, 2, 3, 4].map(i => ({ id: `support:1:${i}`, kind: 'supports', target: {} }))];
  const a = selectValidationComponents(comps, { build: 'sha', perKind: 3 }), b = selectValidationComponents([...comps].reverse(), { build: 'sha', perKind: 3 });
  assert.deepEqual(a, b);
  const tree = a.filter(id => id.startsWith('node:')).map(id => componentStratum(comps.find(c => c.id === id)));
  assert.equal(tree.length, 3); assert.equal(new Set(tree).size, 3);
  const items = a.filter(id => id.startsWith('item:')).map(id => componentStratum(comps.find(c => c.id === id)));
  assert.deepEqual([...items].sort(), ['magic', 'rare', 'unique']);
  assert.equal(a.filter(id => id.startsWith('support:')).length, 3);
  const seeds = new Set(Array.from({ length: 6 }, (_, i) => selectValidationComponents(comps, { build: 'sha', seed: 's' + i, perKind: 3 }).join()));
  assert(seeds.size > 1);
});

test('evaluation generator uses the delivery protocol from the policy; schema 3 keeps the former protocol', () => {
  const r = generatorRun('Elementalist');
  assert.equal(r.args.seed, 'both'); assert.equal('joint_search' in r.request, false); assert.equal(r.args.concurrency, 1); assert.equal(r.skill, 'Fireball');
  const legacy = generatorRun('Elementalist', LEGACY_POLICY_V3);
  assert.equal(legacy.args.seed, 'none'); assert.equal(legacy.request.joint_search, false);
});

test('bounded parallel map keeps input order, settles all and rethrows the first error in order', async () => {
  let active = 0, peak = 0;
  const out = await mapLimit([30, 5, 20, 1, 10], 2, async (ms, i) => { active++; peak = Math.max(peak, active); await new Promise(r => setTimeout(r, ms)); active--; return i; });
  assert.deepEqual(out, [0, 1, 2, 3, 4]); assert.equal(peak, 2);
  const seen = [];
  await assert.rejects(mapLimit([1, 2, 3], 3, async x => { seen.push(x); if (x > 1) throw new Error('e' + x); }), /e2/);
  assert.deepEqual(seen.sort(), [1, 2, 3]);
  assert.deepEqual(ablationBudget({ hosts: 8 }), { hosts: 8, concurrency: 4, builds: 2 });
  assert.deepEqual(ablationBudget({ hosts: 3 }), { hosts: 3, concurrency: 3, builds: 1 });
  assert.deepEqual(ablationBudget({ hosts: 1 }), { hosts: 1, concurrency: 1, builds: 1 });
});

test('evaluation trigger counts new families since the last evaluation; identical model is never evaluated', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'poe-trigger-'));
  try {
    const base = ensureBaseline(root);
    assert.equal((await evaluateCandidate(base, { root })).decision, 'unchanged');
    const report = sha => ({ game: 'poe1', patch: '3.30', scenario: 'sustained', thresholds: { core: 25, major: 10, minor: 2 }, contract: { input_sha256: sha, calculation_contract_sha256: 'c', engine_commit: JSON.parse(fs.readFileSync(new URL('../environment.lock.json', import.meta.url))).versions.pob_commit, scenario: 'sustained' }, baseline: { values: { dps: 1 }, engine_warnings: [] }, rows: [{ kind: 'supports', label: 'Support X', tier: 'core', offense_loss_pct: 30 }] });
    const add = n => { for (let i = 0; i < n; i++) { const id = `f${fs.readdirSync(path.join(root, 'research/lab')).length}-${i}-${Math.random().toString(16).slice(2, 8)}`; atomicJson(path.join(root, `research/lab/cards/${id}.json`), { identity: { level: 95, file: `${id}.xml`, pob_sha256: id }, signature: id, features: { ascendancy: 'Elementalist' } }); atomicJson(path.join(root, `research/lab/corpus/ablation/${id}.json`), report(id)); } };
    add(2);
    const c1 = snapshotModel(root);
    const t1 = evaluationTrigger(c1.id, { root });
    assert.equal(t1.evaluate, false); assert.equal(t1.new_families, 2); assert.equal(t1.reference, base);
    assert.equal(evaluationTrigger(c1.id, { root, minNewFamilies: 2 }).evaluate, true);
    process.env.POE_EVAL_MIN_NEW_FAMILIES = '1';
    try { assert.equal(evaluationTrigger(c1.id, { root }).evaluate, true); } finally { delete process.env.POE_EVAL_MIN_NEW_FAMILIES; }
    // An evaluation of c1 moves the reference: only families after it count.
    atomicJson(path.join(root, 'research/lab/learning/evaluations', c1.id + '.json'), { baseline: base, candidate: c1.id, decision: 'rejected', at: new Date().toISOString(), policy: POLICY });
    add(3);
    const c2 = snapshotModel(root), t2 = evaluationTrigger(c2.id, { root });
    assert.equal(t2.reference, c1.id); assert.equal(t2.new_families, 3); assert.equal(t2.evaluate, false);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('activate code check: code fingerprint equals the snapshot provenance hash without a snapshot', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'poe-code-'));
  try { assert.equal(codeFingerprint(), snapshotModel(root).provenance.code_sha256); } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
