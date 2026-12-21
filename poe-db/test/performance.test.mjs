import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { agent, lazyModules } from '../scripts/agent.mjs';
import { runBatch } from '../scripts/analysis-engine.mjs';
import fs from 'node:fs';
import { runPob } from '../scripts/pob.mjs';
import { canonicalJson } from '../scripts/analysis-core.mjs';
import { calculationControl, withCalculationControl } from '../scripts/calculation-control.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// agent.mjs loads command modules on first use through require(esm); a module with top-level await (or one that
// imports such a module) would fail only when its command is called, so every lazy module is loaded here.
test('every lazily loaded command module loads synchronously', () => {
  for (const [name, load] of Object.entries(lazyModules)) assert.equal(typeof load(), 'object', name);
  assert.ok(Object.keys(agent(['help', '--full']).commands).length > 50);
});

// The analysis batch pool runs jobs in worker threads; a failing job must still come back as { error } per job.
test('analysis batch pool reports per-job errors like the pob run CLI', () => {
  const batch = runBatch({ file: path.join(root, 'fixtures/fireball-control.xml'), scenario: 'sustained', changesList: [{ unknown_change: 1 }, { config: [] }], concurrency: 2 });
  assert.equal(batch.runs, 2);
  const errors = [...batch.results.values()].map(r => r.error).sort();
  assert.deepEqual(errors, ['Unsupported change: unknown_change', 'config must be an object']);
});

test('mixed batch keeps input order, validation, exact output and one charge per unique key', () => {
  const file = path.join(root, 'fixtures/fireball-control.xml'), input = fs.readFileSync(file);
  const bad = { config: [] }, good = { config: { conditionKilledRecently: false } };
  for (const full of [false, true]) {
    const direct = runPob({ input, scenario: 'sustained', changes: good, full });
    const control = calculationControl({ limit: 2 });
    const { results, runs } = withCalculationControl(control, () =>
      runBatch({ file, full, changesList: [bad, good, good], concurrency: 1 }));
    assert.equal(runs, 2);
    assert.equal(control.used, 2);
    assert.deepEqual([...results.keys()], [canonicalJson(bad), canonicalJson(good)]);
    assert.equal(results.get(canonicalJson(bad)).error, 'config must be an object');
    assert.deepEqual(results.get(canonicalJson(good)), JSON.parse(JSON.stringify({ ...direct, cache_hit: true })));
  }
});

test('a timed-out lane cannot deliver a stale reply to the next batch', () => {
  const file = path.join(root, 'fixtures/fireball-control.xml');
  const run = (changes, timeoutPerRun) => [...runBatch({ file, changesList: [changes], timeoutPerRun }).results.values()][0];
  assert.match(run({ invalid: true }, 0).error, /timeout|Unsupported change/);
  assert.equal(run({ config: [] }).error, 'config must be an object');
});
