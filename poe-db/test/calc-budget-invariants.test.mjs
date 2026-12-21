// P0 (wave 4): invariants of the generation calculation budget. Regressions at 3b came from a share shift, not from
// a gate; these checks keep the split explicit. They use the pure ledger only (no PoB).
import test from 'node:test';
import assert from 'node:assert/strict';
import { reserveLedger, repairReserve } from '../scripts/design-seed-repair.mjs';

const simulate = (jobs, reserve, left, { skip = new Set() } = {}) => {
  const l = reserveLedger(reserve, jobs);
  let w = jobs.reduce((x, j) => x + j.weight, 0);
  return jobs.map((j, i) => {
    if (skip.has(i)) { w -= j.weight; return 0; }
    const f = Math.min(left, l.fair(j, left, w)); left -= f; w -= j.weight; return f;
  });
};

const mixes = [
  [{ kind: 'seed', weight: 3 }, { kind: 'scratch', weight: 1 }, { kind: 'scratch', weight: 1 }],
  [{ kind: 'scratch', weight: 1 }, { kind: 'seed', weight: 2 }, { kind: 'seed', weight: 2 }, { kind: 'scratch', weight: 2 }],
  [{ kind: 'seed', weight: 2 }, { kind: 'seed', weight: 2 }],
  [{ kind: 'scratch', weight: 1 }, { kind: 'scratch', weight: 1 }],
];

test('budget: shares never exceed the job budget and are never negative', () => {
  for (const jobs of mixes) for (const total of [40, 160, 1000]) {
    const reserve = repairReserve(total);
    const shares = simulate(jobs, reserve, total - reserve);
    assert.ok(shares.every(s => s >= 0), JSON.stringify(shares));
    assert.ok(shares.reduce((a, b) => a + b, 0) <= total - reserve + 1e-9);
  }
});

test('budget: with scratch jobs present a seed share equals its no-reserve share', () => {
  for (const jobs of mixes.filter(m => m.some(j => j.kind === 'scratch') && m.some(j => j.kind === 'seed'))) {
    const total = 160, reserve = repairReserve(total);
    const a = simulate(jobs, reserve, total - reserve), b = simulate(jobs, 0, total);
    jobs.forEach((j, i) => { if (j.kind === 'seed') assert.ok(Math.abs(a[i] - b[i]) < 1e-9, `seed ${i}: ${a[i]} vs ${b[i]}`); });
  }
});

test('budget: scratch jobs together pay exactly the reserve', () => {
  const jobs = mixes[1], total = 160, reserve = repairReserve(total);
  const a = simulate(jobs, reserve, total - reserve), b = simulate(jobs, 0, total);
  const paid = jobs.reduce((x, j, i) => x + (j.kind === 'scratch' ? b[i] - a[i] : 0), 0);
  assert.ok(Math.abs(paid - reserve) < 1e-9);
});

test('budget: seeds only, the reserve still comes out of the job budget (capped by what is left)', () => {
  const jobs = mixes[2], total = 160, reserve = repairReserve(total);
  const shares = simulate(jobs, reserve, total - reserve);
  assert.ok(Math.abs(shares.reduce((a, b) => a + b, 0) - (total - reserve)) < 1e-9);
});

test('budget: a skipped (resumed) job leaves its weight to nobody and the total stays bounded', () => {
  const jobs = mixes[1], total = 160, reserve = repairReserve(total);
  const shares = simulate(jobs, reserve, total - reserve, { skip: new Set([0]) });
  assert.equal(shares[0], 0);
  assert.ok(shares.reduce((a, b) => a + b, 0) <= total - reserve + 1e-9);
});
