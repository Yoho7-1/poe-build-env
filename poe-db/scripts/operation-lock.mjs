import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { atomicJson, readJson, projectRoot } from './workspace.mjs';

export function operationLock(root = projectRoot, inherited = null) {
  const dir = path.join(root, 'research/lab/jobs');
  fs.mkdirSync(dir, { recursive: true });
  const lease = path.join(dir, 'operation-lease.json');
  const db = new DatabaseSync(path.join(dir, 'operation.sqlite'));
  if (inherited && fs.existsSync(lease) && readJson(lease).token === inherited) {
    let locked = false;
    try { db.exec('BEGIN EXCLUSIVE'); db.exec('ROLLBACK'); } catch { locked = true; }
    if (locked) { db.close(); return Object.assign(() => {}, { token: inherited }); }
  }
  try { db.exec('BEGIN EXCLUSIVE'); } catch (e) { db.close(); throw new Error('Local operation locked by another CLI/UI job', { cause: e }); }
  const token = randomUUID();
  try { atomicJson(lease, { token, pid: process.pid }); } catch (e) { db.close(); throw e; }
  let released = false;
  return Object.assign(() => {
    if (released) return;
    released = true;
    try { fs.rmSync(lease, { force: true }); } finally { db.exec('ROLLBACK'); db.close(); }
  }, { token });
}

export function withOperation(work, root = projectRoot) {
  const release = operationLock(root, process.env.POE_OPERATION_TOKEN);
  try {
    const result = work();
    if (result?.then) return Promise.resolve(result).finally(release);
    release(); return result;
  } catch (e) { release(); throw e; }
}
