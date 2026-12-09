// Calculation contract by explicit adapter version (not by adapter file hashes) and deterministic engine_warnings.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { dbRoot } from '../scripts/workspace.mjs';
import { runPob, verifyEngine, calculationContract, adapterFilesSha256, hostKey, sortedWarnings, isCalculationCached, ADAPTER_CONTRACT } from '../scripts/pob.mjs';

const hex = /^[a-f0-9]{64}$/;
const fixture = fs.readFileSync(path.join(dbRoot, 'fixtures/fireball-control.xml'), 'utf8');

test('contract is the pinned value or source + adapter version, never the adapter file hashes', () => {
  const fp = verifyEngine().source_fingerprint;
  assert.ok(Number.isInteger(ADAPTER_CONTRACT.version) && ADAPTER_CONTRACT.version >= 1);
  const pin = ADAPTER_CONTRACT.pinned;
  if (pin) {
    assert.match(pin.contract_sha256, hex);
    if (pin.source_fingerprint === fp) assert.equal(calculationContract(fp), pin.contract_sha256);
  }
  const other = calculationContract('another-source');
  assert.match(other, hex);
  assert.notEqual(other, pin?.contract_sha256);
  assert.equal(calculationContract('another-source'), other, 'stable for one source and version');
  // The file hashes stay provenance and the host key; they do not key the cache.
  assert.match(adapterFilesSha256(fp), hex);
  assert.match(hostKey(fp), hex);
  assert.notEqual(hostKey(fp), calculationContract(fp));
});

test('engine_warnings are sorted copies; other values pass through', () => {
  const lines = ['b warning', 'A warning', 'a warning'];
  assert.deepEqual(sortedWarnings(lines), ['A warning', 'a warning', 'b warning']);
  assert.deepEqual(lines, ['b warning', 'A warning', 'a warning'], 'input untouched');
  assert.equal(sortedWarnings(undefined), undefined);
  assert.deepEqual(sortedWarnings({}), {});
});

test('a calculation carries the contract, sorted warnings and is visible to the cache probe', { timeout: 240000 }, () => {
  const r = runPob({ input: fixture, scenario: 'sustained' });
  assert.equal(r.calculation_contract_sha256, calculationContract(verifyEngine().source_fingerprint));
  assert.deepEqual(r.engine_warnings, [...r.engine_warnings].sort());
  assert.equal(isCalculationCached({ input: fixture, scenario: 'sustained' }), true);
  assert.equal(isCalculationCached({ input: fixture + `\n<!-- probe ${Date.now()} -->`, scenario: 'sustained' }), false);
});
