import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { taskStrength, seedReference, deliveredOrigin, strengthWarnings, strengthRatio, seedScope } from '../scripts/scoreboard-strength.mjs';
import { withStrength, summarizeScoreboard } from '../scripts/scoreboard.mjs';

const row = (metrics, status = 'passed') => ({ task: 't', status, metrics: { boss_dps: null, ehp: null, weakest_max_hit: null, ...metrics }, constraints: { request_fit: true }, criteria: [], unknowns: {}, calculations: {} });
const gen = { prototypes: [
  { id: 'fb', origin: 'scratch', status: 'passed', metrics: { boss_dps: 30000, ehp: 16000, weakest_max_hit: 5000 } },
  { id: 'fb--seed', origin: 'corpus_seed', status: 'rejected', failures: [{ code: 'item_unavailable_in_league' }, { code: 'item_unavailable_in_league' }], metrics: { boss_dps: 2e6, ehp: 40000, weakest_max_hit: null } },
  { id: 'fb--source-2--seed', origin: 'corpus_seed', status: 'rejected', metrics: { boss_dps: null, ehp: 90000, weakest_max_hit: 9000 } }] };

test('strength: best seed per metric keeps id, status and failure codes', () => {
  const s = seedReference(gen);
  assert.equal(s.boss_dps.id, 'fb--seed'); assert.deepEqual(s.boss_dps.failures, ['item_unavailable_in_league']);
  assert.equal(s.ehp.value, 90000); assert.equal(s.weakest_max_hit.id, 'fb--source-2--seed');
  assert.equal(seedReference({ prototypes: [gen.prototypes[0]] }), null);
});

test('strength: delivered id comes from the replay state file (Windows or POSIX separators)', () => {
  assert.deepEqual(deliveredOrigin({ coverage: { replay: { state_file: 'a\\tasks\\t\\generation\\prototypes\\fb.xml.state.json' } } }, gen), { id: 'fb', origin: 'scratch' });
  assert.deepEqual(deliveredOrigin({ coverage: { replay: { state_file: 'a/fb--seed.xml.state.json' } } }, gen), { id: 'fb--seed', origin: 'corpus_seed' });
  assert.deepEqual(deliveredOrigin({}, gen), { id: null, origin: null });
});

test('strength: a generator fallback far below the best seed warns; a delivered seed only gets seed notes', () => {
  const r = row({ boss_dps: 30000, ehp: 16000, weakest_max_hit: 5000 }), seeds = seedReference(gen);
  const fb = taskStrength(r, { seeds, origin: 'scratch' });
  assert.equal(fb.status, 'warning');
  assert.deepEqual(fb.warnings.map(w => w.metric), ['boss_dps', 'ehp']); // 5000/9000 > 0.25: no max hit warning
  assert.equal(fb.warnings[0].reference_status, 'rejected');
  const sd = taskStrength(r, { seeds, origin: 'corpus_seed' });
  assert.equal(sd.status, 'ok'); assert.equal(sd.warnings.length, 0); assert.equal(sd.seed_notes.length, 2);
  assert.equal(taskStrength(r, { seeds, origin: 'corpus_seed', scope: 'all' }).status, 'warning');
  // Unknown origin: the would-be warning is unknown, not a warning.
  const un = taskStrength(r, { seeds, origin: null });
  assert.equal(un.status, 'unknown'); assert.equal(un.unknown.find(u => u.reason === 'delivered_origin_unknown').would_warn.metric, 'boss_dps');
});

test('strength: unknown metrics give unknown, never a warning or zero; threshold is explicit', () => {
  const s = taskStrength(row({ boss_dps: null, ehp: 16000 }), { baselineRow: { status: 'passed', metrics: { boss_dps: 4e7, ehp: null, weakest_max_hit: null } } });
  assert.equal(s.status, 'unknown'); assert.equal(s.warnings.length, 0);
  assert.deepEqual(s.unknown.map(u => u.reason), ['delivered_metric_unknown', 'baseline_metric_unknown', 'delivered_metric_unknown']);
  const base = { status: 'passed', metrics: { boss_dps: 100000, ehp: 20000, weakest_max_hit: 6000 } };
  assert.equal(taskStrength(row({ boss_dps: 30000, ehp: 20000, weakest_max_hit: 6000 }), { baselineRow: base }).status, 'ok'); // 0.3 > 0.25
  assert.equal(taskStrength(row({ boss_dps: 30000, ehp: 20000, weakest_max_hit: 6000 }), { baselineRow: base, ratio: 0.5 }).status, 'warning');
  assert.equal(taskStrength(row({ boss_dps: 1 }), { baselineRow: null }).unknown[0].reason, 'baseline_task_missing');
  assert.equal(taskStrength(row({}, 'no_prototype'), { baselineRow: base }).status, 'not_applicable');
  assert.throws(() => strengthRatio(1)); assert.throws(() => strengthRatio('x')); assert.throws(() => seedScope('rejected'));
});

test('strength: scoreboard warnings are informational and leave gates unchanged', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-strength-')), bdir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-strength-base-'));
  fs.mkdirSync(path.join(dir, 'tasks', 't', 'generation'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'tasks', 't', 'generation', 'report.json'), JSON.stringify(gen));
  fs.writeFileSync(path.join(dir, 'tasks', 't', 'report.json'), JSON.stringify({ coverage: { replay: { state_file: 'x/fb.xml.state.json' } } }));
  fs.writeFileSync(path.join(bdir, 'scoreboard.json'), JSON.stringify({ task_set_sha256: 'old', rows: [{ task: 't', status: 'passed', metrics: { boss_dps: 4e7, ehp: 80000, weakest_max_hit: 6000 } }] }));
  const sb = { task_set_sha256: 'new', rows: [row({ boss_dps: 30000, ehp: 16000, weakest_max_hit: 5000 })] };
  const gates = summarizeScoreboard(sb.rows);
  withStrength(sb, dir, { baseline: bdir });
  const { strength_warnings: sw, ...rest } = sb.summary;
  assert.deepEqual(rest, gates);
  assert.equal(sw.tasks_with_warning, 1); assert.equal(sw.baseline_same_task_set, false); assert.equal(sw.informational, true);
  assert.match(sw.reason, /0\.25 x reference/);
  assert.ok(sw.warnings.includes('t:baseline:boss_dps 30000 < 40000000'));
  assert.ok(sw.warnings.some(w => w.startsWith('t:seed:boss_dps 30000 < 2000000 (fb--seed, rejected)')));
  // Without a scoreboard directory only the baseline is compared.
  assert.equal(strengthWarnings(sb, { baseline: bdir }).tasks[0].warnings.every(w => w.reference === 'baseline'), true);
});
