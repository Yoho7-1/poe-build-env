// Roadmap 7a protocol (learning-effect.mjs): task selection, tiers, side environments and the paired verdict, with a
// stubbed scoreboard (no PoB).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { heldoutTasks, assignTiers, sideResult, runEffect, planEffect } from '../scripts/learning-effect.mjs';
import { orderByModel, modelOrderEnabled } from '../scripts/model-order.mjs';

const gems = new Map([['a', { name: 'Arc', is_support: false }], ['b', { name: 'Vaal Arc', is_support: false }], ['c', { name: 'Fireball', is_support: false }], ['d', { name: 'Spell Echo', is_support: true }], ['e', { name: 'Cyclone', is_support: false }]]);
const card = (ascendancy, main_skill, warnings = []) => ({ signature: ascendancy + main_skill, features: { ascendancy, main_skill }, quality: { engine_warnings: warnings } });

test('held-out families: valid active non-Vaal skills, deduplicated, untrained first, stable order', () => {
  const cards = [card('Elementalist', 'Arc'), card('Elementalist', 'Arc'), card('Gladiator', 'Vaal Arc'), card('Witch', 'Spell Echo'), card('None', 'Arc'),
    card('Slayer', 'Cyclone'), card('Hierophant', 'Fireball', ['You do not meet the Intelligence requirement of Fireball']), card('Juggernaut', 'Fireball'), card('Deadeye', 'Fireball')];
  const trained = new Set(['Slayer|Cyclone']);
  const h = heldoutTasks({ cards, gems, exclude: new Set(['Deadeye|Fireball']), trained, count: 3, seed: 's' });
  assert.equal(h.available, 3);
  assert.deepEqual(h.tasks.map(t => t.signature).slice(-1), ['Slayer|Cyclone'], 'trained family last');
  assert.deepEqual(new Set(h.tasks.map(t => t.signature)), new Set(['Elementalist|Arc', 'Juggernaut|Fireball', 'Slayer|Cyclone']));
  assert.deepEqual(h.skipped.map(s => s.reason).sort(), ['Vaal skill as main skill', 'critical PoB warning in the source build', 'main skill is not a known active gem', 'no ascendancy or main skill']);
  assert.deepEqual(heldoutTasks({ cards, gems, trained, count: 3, seed: 's' }).tasks.map(t => t.id), heldoutTasks({ cards: [...cards].reverse(), gems, trained, count: 3, seed: 's' }).tasks.map(t => t.id));
  assert.ok(h.tasks.every(t => t.tier === 'independent' && t.request.skill && t.request.classes[0].ascendancy));
  const tiers = assignTiers(h.tasks, trained);
  assert.equal(tiers.find(t => t.signature === 'Slayer|Cyclone').tier, 'validation');
  assert.equal(tiers.find(t => t.signature === 'Slayer|Cyclone').tier_reason, 'family in model training data');
});

test('side result: unknown stays null, never a pass', () => {
  const r = sideResult({ status: 'passed', metrics: { boss_dps: 1, ehp: 2, weakest_max_hit: 3, mana_sustain: null }, constraints: { request_fit: null }, calculations: { budget: 10, used: 9 } });
  assert.deepEqual(r.constraints, { request_fit: null, mana_sustained: null });
  assert.deepEqual(r.calculations, { budget: 10, used: 9 });
  assert.equal(sideResult(null).status, 'not_evaluated');
});

test('ordering switch: POE_LEARNING_ORDER=off keeps the pool order', () => {
  const model = { kind: 'tier', keys: {}, default: { tier: 'minor' } };
  const pool = ['x', 'y', 'z'];
  const saved = process.env.POE_LEARNING_ORDER;
  try {
    process.env.POE_LEARNING_ORDER = 'off';
    assert.equal(modelOrderEnabled(), false);
    assert.deepEqual(orderByModel(pool, v => ({ kind: 'supports', label: v }), { version: { model } }), pool);
  } finally { if (saved == null) delete process.env.POE_LEARNING_ORDER; else process.env.POE_LEARNING_ORDER = saved; }
  assert.equal(modelOrderEnabled(), saved !== 'off');
});

test('7a run: each side under its own environment, equal budget, paired verdict over tiers', async () => {
  const plan = await planEffect({ only: ['guardian-skeletons', 'jugg-ground-slam'], policy: { generation_calcs: 8, refinement_calcs: 1, robustness_calcs: 1 }, fingerprint: () => 'fp' });
  assert.equal(plan.protocol.budget_per_side, 10);
  assert.deepEqual(plan.protocol.tasks.map(t => [t.id, t.tier]), [['jugg-ground-slam', 'validation'], ['guardian-skeletons', 'independent']]);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'poe-7a-'));
  const seen = [], savedOrder = process.env.POE_LEARNING_ORDER, savedModel = process.env.POE_LEARNING_MODEL;
  try {
    const runScoreboard = ({ tasks, policy }) => {
      const side = process.env.POE_LEARNING_ORDER === 'off' ? 'baseline' : 'candidate';
      seen.push([tasks[0].id, side, path.basename(process.env.POE_LEARNING_MODEL ?? '')]);
      const dps = side === 'baseline' ? 100 : 120;
      return { rows: [{ status: 'passed', metrics: { boss_dps: dps, ehp: 10, weakest_max_hit: 5, mana_sustain: 1 }, constraints: { request_fit: true },
        calculations: { budget: policy.generation_calcs + policy.refinement_calcs + policy.robustness_calcs, used: 10 } }] };
    };
    const r = await runEffect({ out: path.join(out, 'run'), only: ['guardian-skeletons', 'jugg-ground-slam'], policy: { generation_calcs: 8, refinement_calcs: 1, robustness_calcs: 1 },
      fingerprint: () => 'fp', runScoreboard, lock: () => Object.assign(() => {}, { token: 't' }) });
    assert.deepEqual(seen.map(s => s.slice(0, 2)), [['jugg-ground-slam', 'baseline'], ['jugg-ground-slam', 'candidate'], ['guardian-skeletons', 'baseline'], ['guardian-skeletons', 'candidate']]);
    assert.ok(seen.every(s => s[2].endsWith('.json')), 'both sides use the active model file');
    assert.deepEqual(r.results.map(x => [x.task, x.status, x.fair]), [['jugg-ground-slam', 'improved', true], ['guardian-skeletons', 'improved', true]]);
    assert.equal(r.summary.verdict, 'inconclusive', 'one independent task is below the protocol minimum');
    assert.equal(process.env.POE_LEARNING_ORDER, savedOrder);
    assert.equal(process.env.POE_LEARNING_MODEL, savedModel);
    assert.ok(fs.existsSync(path.join(out, 'run', 'protocol.json')) && fs.existsSync(path.join(out, 'run', 'plan.json')));
    await assert.rejects(runEffect({ out: path.join(out, 'run'), fingerprint: () => 'fp', runScoreboard, lock: () => Object.assign(() => {}, { token: 't' }) }), /new directory/);
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});
