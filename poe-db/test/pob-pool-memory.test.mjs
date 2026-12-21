import test from 'node:test';
import assert from 'node:assert/strict';
import { memoryAllowsHost, HOST_MEMORY_MB } from '../scripts/pob-pool.mjs';

test('PoB pool: the first host always starts, further ones only with free memory above the reserve', () => {
  const old = process.env.POB_MEMORY_RESERVE_MB; delete process.env.POB_MEMORY_RESERVE_MB;
  try {
    assert.equal(memoryAllowsHost(0, 100), true);
    assert.equal(memoryAllowsHost(1, 4096), false);
    assert.equal(memoryAllowsHost(5, HOST_MEMORY_MB + 4096), true);
    assert.equal(memoryAllowsHost(5, HOST_MEMORY_MB + 4096, 1), false); // a fresh host still has to grow
    process.env.POB_MEMORY_RESERVE_MB = '0';
    assert.equal(memoryAllowsHost(1, HOST_MEMORY_MB), true);
  } finally { if (old == null) delete process.env.POB_MEMORY_RESERVE_MB; else process.env.POB_MEMORY_RESERVE_MB = old; }
});
