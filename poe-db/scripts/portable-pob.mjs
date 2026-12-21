import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { dbRoot, hashFile, readJson } from './workspace.mjs';

// Portable installs have no checkout. Pin the complete tracked file list as well as each file.
export function portableManifest() {
  const file = path.join(dbRoot, 'vendor/pob-source.json');
  const manifest = readJson(file);
  const entries = manifest.files.map(f => [f.file, f.sha256, f.bytes]).sort();
  if (createHash('sha256').update(JSON.stringify(entries)).digest('hex') !== 'e361542f13ab43c90d84a3c7b9ec83530d69fb30a7208c434505ded0c1d161d3')
    throw Error('Unexpected portable PoB manifest. Extract a fresh release.');
  if (manifest.commit !== readJson(path.join(dbRoot, 'environment.lock.json')).versions.pob_commit)
    throw Error('Portable PoB commit mismatch');
  return manifest;
}

export async function installEntry(directory, commit, entry, download = fetch) {
  const target = path.join(directory, entry.file);
  if (fs.existsSync(target) && hashFile(target) === entry.sha256) return;
  const url = 'https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding/' + commit + '/' + entry.file;
  const response = await download(url, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw Error('HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length !== entry.bytes || createHash('sha256').update(bytes).digest('hex') !== entry.sha256)
    throw Error('PoB SHA-256 mismatch for ' + entry.file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = target + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, bytes, { flag: 'wx' });
    fs.renameSync(tmp, target);
  } finally { fs.rmSync(tmp, { force: true }); }
}

export async function installPortablePob() {
  const directory = path.join(dbRoot, 'vendor/pob');
  if (fs.existsSync(path.join(directory, '.git'))) throw Error('Use setup-pob.mjs for a Git checkout');
  const { files, commit } = portableManifest();
  let next = 0, done = 0;
  async function worker() {
    while (next < files.length) {
      const entry = files[next++];
      for (let attempt = 1; ; attempt++) {
        try { await installEntry(directory, commit, entry); break; }
        catch (error) {
          if (attempt === 3) throw Error(entry.file + ': ' + error.message + '. Check GitHub access and restart START.cmd.');
          await new Promise(resolve => setTimeout(resolve, attempt * 1000));
        }
      }
      if (++done % 40 === 0 || done === files.length) console.log('PoB verified: ' + done + '/' + files.length);
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
}
