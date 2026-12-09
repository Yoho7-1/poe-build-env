// Bounded parallelism for learning work (SYSTEM-ROADMAP 7e): ablations of several builds and generator runs of a
// model evaluation run at the same time, each in its own Node process, within the PoB host budget of this computer.
// Results are returned in input order, so reports built from them do not depend on which job finished first.
// Each job is the same synchronous call as before (analyzeAblation / generate); only the scheduling changes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { maxHosts } from './pob-pool.mjs';

const selfScript = fileURLToPath(import.meta.url);

// PoB host budget: POB_HOSTS when set, otherwise min(8, CPUs - 2) (the pool's own limit). A build ablation uses up to
// `concurrency` hosts; `builds` ablations run at once so that builds x concurrency <= hosts.
export function ablationBudget({ hosts = maxHosts(), perBuild = 4 } = {}) {
  const h = Math.max(1, Math.floor(hosts));
  const concurrency = Math.max(1, Math.min(perBuild, h));
  return { hosts: h, concurrency, builds: Math.max(1, Math.floor(h / concurrency)) };
}

// Ordered map with at most `limit` calls in flight. Every started call settles before the result is returned; the
// first error in input order is rethrown afterwards (deterministic, no orphaned work). stopWhen(error) ends dispatch.
export async function mapLimit(items, limit, fn, { stopWhen = () => false } = {}) {
  const out = new Array(items.length), errors = new Array(items.length);
  let next = 0, halted = false;
  const lane = async () => {
    while (!halted && next < items.length) {
      const i = next++;
      try { out[i] = await fn(items[i], i); } catch (e) { errors[i] = e; if (stopWhen(e)) halted = true; }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, lane));
  const first = errors.findIndex(e => e !== undefined);
  if (first >= 0) throw errors[first];
  return out;
}

// One job in a child Node process: { type: 'ablation', args } | { type: 'generate', args, skill }.
// env adds variables for that process only (e.g. POE_LEARNING_MODEL), the parent environment is not touched.
export function runJob(spec, { env = {}, timeout = 4 * 3600000 } = {}) {
  const dir = path.join(os.tmpdir(), `poe-learning-job-${randomUUID()}`);
  fs.mkdirSync(dir, { recursive: true });
  const input = path.join(dir, 'job.json'), output = path.join(dir, 'result.json');
  fs.writeFileSync(input, JSON.stringify({ ...spec, output }));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [selfScript, input], { env: { ...process.env, ...env }, windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => child.kill(), timeout);
    child.stderr.on('data', b => { stderr = (stderr + b).slice(-8000); });
    child.on('error', e => { clearTimeout(timer); cleanup(); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      let result = null;
      try { result = JSON.parse(fs.readFileSync(output, 'utf8')); } catch {}
      cleanup();
      if (result?.error) return reject(new Error(result.error));
      if (code !== 0 || !result) return reject(new Error(`Learning job failed (${code}): ${stderr.trim().slice(-2000)}`));
      resolve(result.value);
    });
  });
  function cleanup() { if (path.basename(dir).startsWith('poe-learning-job-')) fs.rmSync(dir, { recursive: true, force: true }); }
}

async function childMain(file) {
  const spec = JSON.parse(fs.readFileSync(file, 'utf8'));
  let value;
  try {
    if (spec.type === 'ablation') {
      const { analyzeAblation } = await import(pathToFileURL(path.join(path.dirname(selfScript), 'analysis-ablation.mjs')));
      value = analyzeAblation(spec.args);
    } else if (spec.type === 'generate') {
      const { generate, loadGems } = await import(pathToFileURL(path.join(path.dirname(selfScript), 'design-generate.mjs')));
      const gem = [...loadGems().values()].find(g => g.name === spec.skill && !g.is_support);
      if (!gem) throw new Error('Missing neutral fixture skill ' + spec.skill);
      value = generate({ ...spec.args, onlyGems: [gem.id] });
    } else throw new Error('Unknown learning job ' + spec.type);
    fs.writeFileSync(spec.output, JSON.stringify({ value }));
  } catch (e) {
    fs.writeFileSync(spec.output, JSON.stringify({ error: String(e?.message ?? e).slice(0, 4000) }));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === selfScript) childMain(process.argv[2]).catch(e => { console.error(e); process.exitCode = 1; });
