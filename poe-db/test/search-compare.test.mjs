import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { declareComparison, runComparison, searchCompareCommand } from '../scripts/search-compare.mjs';
import { compareDesignSearch } from '../scripts/bench-design-search.mjs';
import { activationHistory, rollbackTo, activate, learningCommand } from '../scripts/learning.mjs';
import { atomicJson } from '../scripts/workspace.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'poe-s7-'));
const metrics = (boss_dps, ehp = 100, weakest_max_hit = 100) => ({ boss_dps, ehp, weakest_max_hit, mana_sustain: 1, resists: { fire: 75, cold: 75, lightning: 75 } });

test('equal-budget comparison: tiers, regression blocks, unequal budget and leakage rejected', () => {
  const out = tmp();
  try {
    const tasks = ['v1', 'i1', 'i2'].map(id => ({ id, tier: id[0] === 'v' ? 'validation' : 'independent', signature: id, request: { id } }));
    assert.throws(() => declareComparison({ budget: 5, tasks: [...tasks, { id: 'leak', tier: 'independent', signature: 'v1', request: {} }], fingerprint: 'f', baseline: { id: 'a' }, candidate: { id: 'b' } }), /overlap/);
    const protocol = declareComparison({ budget: 5, tasks, fingerprint: 'f', thresholds: { min_independent_tasks: 2 }, baseline: { id: 'a' }, candidate: { id: 'b' } });
    const seen = [];
    // Direct engine reservations: both sides are metered by the harness, the candidate hits the cap on v1.
    const report = runComparison(protocol, { out, fingerprint: () => 'f', runSide: (side, task, { budget, control }) => {
      seen.push([side, budget]);
      control.reserve([{}, {}]);
      if (task.id === 'v1' && side === 'b') { control.reserve([{}, {}, {}]); return { status: 'passed', metrics: metrics(120) }; }
      if (task.id === 'i2' && side === 'b') return { status: 'passed', metrics: metrics(150, 90) }; // trade-off on the same task
      return { status: 'passed', metrics: metrics(side === 'b' ? 110 : 100) };
    } });
    assert.ok(seen.every(([, b]) => b === 5));
    const row = id => report.results.find(r => r.task === id);
    assert.equal(row('v1').candidate.calculations.used, 5);
    assert.equal(row('v1').status, 'improved');
    assert.equal(row('i1').status, 'improved');
    assert.equal(row('i2').status, 'regression');
    assert.equal(report.summary.verdict, 'regression');
    assert.equal(report.summary.keep_baseline, true);
    // Hand-edited stored rows are reclassified; a side with its own larger limit is unfair.
    const saved = JSON.parse(fs.readFileSync(path.join(out, 'comparison.json')));
    saved.results[2].candidate.calculations = { budget: 50, used: 40 };
    saved.results[2].status = 'improved';
    fs.writeFileSync(path.join(out, 'comparison.json'), JSON.stringify(saved));
    const summary = searchCompareCommand(['summary', out]);
    assert.equal(summary.tasks[2].status, 'inconclusive');
    assert.match(summary.tasks[2].reasons.join(), /unequal_budget/);
    assert.equal(summary.verdict, 'inconclusive');
    // Protocol is frozen.
    const p = JSON.parse(fs.readFileSync(path.join(out, 'protocol.json')));
    p.budget_per_side = 50; fs.writeFileSync(path.join(out, 'protocol.json'), JSON.stringify(p));
    assert.throws(() => searchCompareCommand(['verify', out]), /changed after declaration/);
    assert.throws(() => runComparison(protocol, { out, fingerprint: () => 'f', runSide: () => ({}) }), /already contains/);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});

test('design-search comparison passes identical budget to both variants and stops on fingerprint drift', () => {
  const out = tmp();
  try {
    const calls = [];
    const generateBuild = o => { calls.push({ budget: o.budgetCalcs, joint: o.request.joint_search }); return { prototypes: [{ status: 'passed', metrics: metrics(o.request.joint_search ? 102 : 100) }], calculations: { used: 3, budget: o.budgetCalcs } }; };
    const cases = [['Juggernaut', 'Ground Slam'], ['Slayer', 'Cyclone']];
    const r = compareDesignSearch({ out, budget: 7, cases, cards: [], model: null, fingerprint: () => 'f', generateBuild, findGem: s => ({ id: s }), notify: () => {}, thresholds: { min_independent_tasks: 1 } });
    assert.deepEqual(calls.map(c => c.budget), [7, 7, 7, 7]);
    assert.deepEqual(r.results.map(x => [x.tier, x.status]), [['validation', 'improved'], ['independent', 'improved']]);
    assert.equal(r.summary.verdict, 'improved');
    let n = 0;
    assert.throws(() => compareDesignSearch({ out: path.join(out, 'drift'), budget: 7, cases, cards: [], model: null, fingerprint: () => (n++ < 2 ? 'f' : 'g'), generateBuild, findGem: s => ({ id: s }), notify: () => {} }), /changed during comparison/);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});

test('rollback restores only an earlier version with recorded acceptance, under revision check', async () => {
  const root = tmp();
  try {
    const dir = path.join(root, 'research/lab/learning');
    const digest = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
    const version = n => { const model = { keys: { n } }, id = digest(n).slice(0, 24); atomicJson(path.join(dir, 'versions', id + '.json'), { id, created_at: '2026-11-2' + n, model, model_sha256: digest(model), training_hashes: [] }); return { id, model_sha256: digest(model) }; };
    const [base, good, rejected] = [version(1), version(2), version(3)];
    atomicJson(path.join(dir, 'evaluations', good.id + '.json'), { decision: 'accepted', candidate: good.id, baseline: base.id, model_sha256: good.model_sha256, at: 'x' });
    atomicJson(path.join(dir, 'evaluations', rejected.id + '.json'), { decision: 'rejected', candidate: rejected.id, baseline: good.id, model_sha256: rejected.model_sha256, at: 'x' });
    const entry = (id, previous, revision, basis) => ({ id, previous, revision, at: 't' + revision, reason: 'r', basis });
    // Rejected candidate was forced active outside the gates (simulated corruption): it is current, history records no basis.
    atomicJson(path.join(dir, 'activation-history.json'), { schema: 1, entries: [entry(base.id, null, 1, { kind: 'initial_baseline' }), entry(good.id, base.id, 2, { kind: 'accepted_evaluation' }), entry(rejected.id, good.id, 3, null)] });
    atomicJson(path.join(dir, 'active.json'), entry(rejected.id, good.id, 3));
    assert.throws(() => rollbackTo(base.id, { expected: good.id, root }), /Revision conflict/);
    assert.throws(() => activate(rejected.id, { expected: rejected.id, root }), /ENOENT|accepted|already/i);
    const p = rollbackTo(base.id, { expected: rejected.id, root });
    assert.equal(p.id, base.id); assert.equal(p.revision, 4);
    assert.throws(() => rollbackTo(rejected.id, { expected: base.id, root }), /no recorded acceptance/);
    const p2 = rollbackTo(good.id, { expected: base.id, root });
    assert.equal(p2.revision, 5);
    const h = activationHistory(root);
    assert.deepEqual(h.map(e => e.id), [base.id, good.id, rejected.id, base.id, good.id]);
    assert.equal(h.at(-1).basis.kind, 'accepted_evaluation'); assert.equal(h.at(-1).basis.via, 'rollback');
    assert.ok(!fs.existsSync(path.join(dir, '.activation-lock')));
    await assert.rejects(learningCommand(['rollback', '--to', 'x', '--bogus', '1']), /Unknown option/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
