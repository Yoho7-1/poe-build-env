import test from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, MIN_PROTOTYPE_CALCS, stepPlan, triagePlan, bestTriage } from '../scripts/design-budget.mjs';
import { uniqueUnparsed } from '../scripts/design-uniques.mjs';
import { splitUnparsed } from '../scripts/design-metrics.mjs';

const sum = p => Object.values(p.alloc).reduce((a, b) => a + b, 0);
test('budget: shares never exceed the prototype share and late steps keep their minimum', () => {
  assert.ok(Math.abs(STEPS.reduce((n, s) => n + s.share, 0) - 1) < 1e-9);
  for (const total of [0, 20, 106, 107, 160, 600, 1000]) assert.ok(sum(stepPlan(total)) <= total, String(total));
  const p = stepPlan(160);
  for (const s of STEPS) assert.ok(p.alloc[s.id] >= s.min);
  // Every step greedily spends its whole cap: the last one still gets its allocation.
  let left = 160; for (const s of STEPS) { const cap = p.cap(s.id, left); assert.ok(cap >= p.alloc[s.id], s.id); left -= cap; }
  assert.equal(left, 0);
  assert.ok(p.cap('supports', 160) > p.cap('supports', 140)); // unused calculations move forward
  assert.throws(() => p.later('nope'), /Unknown budget step/);
  assert.ok(stepPlan(MIN_PROTOTYPE_CALCS - 40).alloc.kit > 0);
});

test('budget: several architectures are tried cheaply, the rest goes to the best', () => {
  assert.equal(triagePlan(600, 1), null); assert.equal(triagePlan(1600, 3), null);
  assert.deepEqual(triagePlan(600, 3), { evaluated: 3, each: 90, deep: true });
  assert.deepEqual(triagePlan(160, 3), { evaluated: 1, each: 160, deep: false });
  const r = (id, status, balanced, boss_dps = null) => ({ id, status, metrics: { balanced, boss_dps } });
  assert.equal(bestTriage([r('a', 'rejected', 900), r('b', 'passed', 500), r('c', 'passed', 700)]).id, 'c');
  assert.equal(bestTriage([r('a', 'passed', 900, 1), r('b', 'passed', 500, 2)], 'boss_dps').id, 'b');
  assert.equal(bestTriage([{ id: 'x', status: 'error' }, r('n', 'rejected', null)]), null);
});

test('uniques: only lines of the taken slots count as the unique\'s own unmodelled text', () => {
  const run = { unparsed_item_modifiers: [{ slot: 'Belt', line: 'Odd line' }, { slot: 'Helmet', line: 'Broken affix' }] };
  const own = uniqueUnparsed(run, ['Belt']);
  assert.deepEqual(own, [{ slot: 'Belt', line: 'Odd line' }]);
  const { ours, author } = splitUnparsed(run.unparsed_item_modifiers, own);
  assert.deepEqual([ours.map(u => u.slot), author.map(u => u.slot)], [['Helmet'], ['Belt']]);
  assert.deepEqual(uniqueUnparsed({}, ['Belt']), []);
});
