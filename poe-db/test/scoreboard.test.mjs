import test from 'node:test';
import assert from 'node:assert/strict';
import { SCOREBOARD_TASKS, DEFAULT_POLICY, scoreTask, summarizeScoreboard, compareScoreboards, taskSetDigest } from '../scripts/scoreboard.mjs';

const gems = new Map([['a', { name: 'Holy Flame Totem', is_support: false, types: ['Spell', 'SummonsTotem', 'Fire', 'Damage'], tags: [] }]]);
const task = SCOREBOARD_TASKS.find(t => t.id === 'hiero-holy-flame-totem');
const report = (metrics, extra = {}) => ({ request: task.request, prototype: 'prototype.xml', status: 'unconfirmed', coverage: { replay: { valid: true } },
  build: { ascendancy: 'Hierophant', main_gems: [{ name: 'Holy Flame Totem' }] }, metrics, prototype_gate: { unknown_checks: [], failed_checks: [] },
  robustness: { status: 'done', overall: 'pass' }, calculations: { total_used: 50 }, ...extra });
const good = { boss_dps: 1e5, rare_dps: 2e5, ehp: 3e4, weakest_max_hit: 6000, life: 5000, mana_sustain: 2 };

test('scoreboard: tasks are tiered, independent families do not leak into validation', () => {
  const sig = new Set(SCOREBOARD_TASKS.filter(t => t.tier === 'validation').map(t => t.signature));
  assert.ok(SCOREBOARD_TASKS.filter(t => t.tier === 'independent').length >= 4);
  assert.ok(SCOREBOARD_TASKS.filter(t => t.tier === 'independent').every(t => !sig.has(t.signature)));
  assert.equal(taskSetDigest(SCOREBOARD_TASKS), taskSetDigest(structuredClone(SCOREBOARD_TASKS)));
});

test('scoreboard: request fit checks minimums, mandatory criteria and scenarios; unknown is not a pass', () => {
  const ok = scoreTask(task, report(good), '.', { gems });
  assert.equal(ok.status, 'passed'); assert.equal(ok.constraints.request_fit, true);
  const low = scoreTask(task, report({ ...good, weakest_max_hit: 4000 }), '.', { gems });
  assert.equal(low.constraints.request_fit, false);
  assert.equal(low.criteria.find(c => c.name === 'minimum:weakest_max_hit').status, 'fail');
  const unknown = scoreTask(task, report(good, { robustness: { status: 'partial', overall: 'unknown' } }), '.', { gems });
  assert.equal(unknown.constraints.request_fit, null);
  const avoided = SCOREBOARD_TASKS.find(t => t.id === 'champion-open-skill');
  const r = scoreTask(avoided, { ...report(good), request: avoided.request, build: { ascendancy: 'Champion', main_gems: [{ name: 'Holy Flame Totem' }] } }, '.', { gems });
  assert.equal(r.criteria.find(c => c.name === 'avoid_themes').status, 'fail');
  const plain = SCOREBOARD_TASKS.find(t => t.id === 'slayer-cyclone');
  const noCriteria = scoreTask(plain, { ...report(good, { robustness: { status: 'partial', overall: 'not_checked' } }), request: plain.request, build: { ascendancy: 'Slayer', main_gems: [{ name: 'Cyclone' }] } }, '.', { gems });
  assert.equal(noCriteria.criteria.some(c => c.name === 'scenarios'), false); assert.equal(noCriteria.constraints.request_fit, true);
  const none = scoreTask(task, null, '.', { gems, error: 'boom' });
  assert.equal(none.status, 'no_prototype'); assert.equal(none.constraints.request_fit, null);
});

test('scoreboard: comparison of two stored runs reuses tier rules and blocks regressions', () => {
  const board = (m, fp) => { const rows = SCOREBOARD_TASKS.map(t => ({ ...scoreTask(task, report(m), '.', { gems }), task: t.id, tier: t.tier }));
    return { task_set_sha256: taskSetDigest(SCOREBOARD_TASKS), policy_sha256: 'p', budget_per_task: 62, fingerprint: fp, rows, summary: summarizeScoreboard(rows) }; };
  const a = board(good, 'a');
  for (const r of a.rows) r.calculations.budget = 62;
  const better = board({ ...good, boss_dps: 2e5 }, 'b'); for (const r of better.rows) r.calculations.budget = 62;
  assert.equal(compareScoreboards(a, better).verdict, 'improved');
  const worse = board({ ...good, ehp: 1e4 }, 'c'); for (const r of worse.rows) r.calculations.budget = 62;
  assert.equal(compareScoreboards(a, worse).verdict, 'regression');
  assert.throws(() => compareScoreboards(a, { ...better, policy_sha256: 'other' }), /policies/);
  assert.equal(a.summary.valid, SCOREBOARD_TASKS.length);
  assert.equal(DEFAULT_POLICY.generation_calcs + DEFAULT_POLICY.refinement_calcs + DEFAULT_POLICY.robustness_calcs, 214);
});
