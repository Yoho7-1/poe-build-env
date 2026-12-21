import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { selectedStats } from '../scripts/pob.mjs';

// The generator reads PoB without full output; every field the resource model reads must survive that filter.
test('trimmed PoB output keeps every field the resource model reads', () => {
  const src = fs.readFileSync(new URL('../scripts/analysis-core.mjs', import.meta.url), 'utf8');
  const start = src.indexOf('export function pobUseRate'), end = src.indexOf('export const metrics');
  const fields = [...new Set([...src.slice(start, end).matchAll(/\bo\.([A-Z][A-Za-z]+)/g)].map(m => m[1]))];
  assert.ok(fields.length > 20);
  assert.deepEqual(fields.filter(f => !selectedStats.includes(f)), []);
});
