import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { installEntry, portableManifest } from '../scripts/portable-pob.mjs';

test('portable engine verifies bytes before replacing files and resumes without network', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poe portable '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { commit, files } = portableManifest();
  assert.ok(files.some(f => f.file === 'runtime/lua51.dll'));
  const entry = { file: 'runtime/sample', bytes: 4, sha256: createHash('sha256').update('good').digest('hex') };
  const file = path.join(dir, entry.file);
  fs.mkdirSync(path.dirname(file));
  fs.writeFileSync(file, 'old');
  await assert.rejects(installEntry(dir, commit, entry, async () => new Response('fake')), /SHA-256/);
  assert.equal(fs.readFileSync(file, 'utf8'), 'old');
  await installEntry(dir, commit, entry, async url => {
    assert.equal(url, 'https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/' + commit + '/runtime/sample');
    return new Response('good');
  });
  await installEntry(dir, commit, entry, () => assert.fail('cached entry downloaded'));
  assert.equal(fs.readFileSync(file, 'utf8'), 'good');
});
