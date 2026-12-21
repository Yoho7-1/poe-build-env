// Synchronous batch interface. Cache hits stay here. Worker threads run the remaining
// calculations in this process so their persistent PoB hosts outlive a single batch.
import fs from 'node:fs';
import os from 'node:os';
import { Worker, MessageChannel, receiveMessageOnPort, SHARE_ENV } from 'node:worker_threads';
import { canonicalJson } from './analysis-core.mjs';
import { currentCalculationControl } from './calculation-control.mjs';
import { readCachedBatch } from './pob.mjs';

const workerScript = new URL('./analysis-batch-worker.mjs', import.meta.url);
const signal = new Int32Array(new SharedArrayBuffer(4));
const lanes = new Set();

function closeLane(lane) {
  if (!lanes.delete(lane)) return;
  // Let runPob unwind its own timeout and release the host lock. Forcibly
  // terminating a worker leaves a lock whose owning PID is still alive.
  lane.port.postMessage(null);
  lane.port.close();
  clearTimeout(lane.retire);
}

function openLane() {
  const { port1: port, port2 } = new MessageChannel();
  const worker = new Worker(workerScript, {
    workerData: { port: port2, signal }, transferList: [port2], env: SHARE_ENV,
    // Do not inherit CLI-only flags such as --input-type or --test.
    execArgv: []
  });
  const lane = { worker, port };
  lanes.add(lane);
  worker.on('error', () => closeLane(lane));
  worker.on('exit', () => closeLane(lane));
  worker.unref();
  port.unref();
  return lane;
}

export const defaultConcurrency = Math.max(1, Math.min(8, os.cpus().length - 2));

// Parent side: run every `changes` object against `file`; returns Map(canonical changes -> result | {error}).
export function runBatch({ file, scenario = 'sustained', changesList, concurrency = defaultConcurrency, timeoutPerRun = 240000, full = false }) {
  const unique = new Map();
  for (const changes of changesList) unique.set(canonicalJson(changes), changes);
  const control = currentCalculationControl();
  control?.reserve([...unique.values()]);
  const started = Date.now(), results = new Map(), keys = [...unique.keys()];
  const summary = () => {
    for(const result of results.values())control?.observe?.(result);
    return {results,elapsed_ms:Date.now()-started,runs:unique.size,concurrency};
  };
  if (!keys.length) return summary();
  if (!Number.isInteger(concurrency) || concurrency < 1) throw Error('Invalid batch concurrency');
  const changes = JSON.parse(JSON.stringify([...unique.values()]));
  let xml;
  try { xml = fs.readFileSync(file, 'utf8'); }
  catch (error) {
    for (const key of keys) results.set(key, { error: error.message });
    return summary();
  }
  let hits;
  try { hits = readCachedBatch(xml, scenario, changes, full); }
  catch { /* Let the normal worker path report invalid input per job. */ }
  const queue = [];
  for (const [i, key] of keys.entries()) {
    results.set(key, hits?.[i]); // Preserve the request order across hits and misses.
    if (!hits?.[i]) queue.push(i);
  }
  control?.boundary();
  if (!queue.length) return summary();

  const active = new Map(), idle = [...lanes];
  for (const lane of idle) clearTimeout(lane.retire);
  let next = 0;
  try {
    while (next < queue.length || active.size) {
      const tick = Atomics.load(signal, 0);
      while (next < queue.length && active.size < concurrency) {
        const timeout = control ? control.timeout(timeoutPerRun) : timeoutPerRun;
        const lane = idle.pop() ?? openLane(), i = queue[next++];
        active.set(lane, { key: keys[i], until: Date.now() + timeout });
        lane.port.postMessage({ xml, scenario, changes: changes[i], full, timeout });
      }
      for (const [lane, job] of active) {
        const reply = receiveMessageOnPort(lane.port)?.message;
        if (!reply && Date.now() < job.until) continue;
        active.delete(lane);
        if (!reply || reply.fatal) {
          closeLane(lane);
          results.set(job.key, { error: reply?.fatal ?? 'timeout after ' + timeoutPerRun + ' ms' });
        } else {
          idle.push(lane);
          results.set(job.key, reply.json ? JSON.parse(reply.json) : { error: reply.error });
        }
      }
      control?.boundary();
      if (active.size && (next === queue.length || active.size === concurrency))
        Atomics.wait(signal, 0, tick, 20);
    }
    return summary();
  } finally {
    for (const lane of active.keys()) closeLane(lane);
    for (const lane of lanes) lane.retire = setTimeout(() => closeLane(lane), 30000).unref();
  }
}

// Output keys returned per PoB comparison variant: everything the analysis metrics and side-effect checks read.
export const variantKeys = ['FullDPS', 'CombinedDPS', 'TotalDPS', 'TotalDot', 'TotalDotDPS', 'AverageDamage', 'Speed', 'TotalIgniteDPS', 'IgniteDPS', 'TotalPoisonDPS', 'PoisonDPS', 'BleedDPS', 'DecayDPS',
  'Life', 'EnergyShield', 'Mana', 'Ward', 'TotalEHP', 'PhysicalMaximumHitTaken', 'FireMaximumHitTaken', 'ColdMaximumHitTaken', 'LightningMaximumHitTaken', 'ChaosMaximumHitTaken',
  'ManaRegenRecovery', 'ManaRegen', 'ManaLeechGainRate', 'ManaPerSecondCost', 'FireResist', 'ColdResist', 'LightningResist', 'ChaosResist', 'EffectiveMovementSpeedMod',
  'Str', 'Dex', 'Int', 'ReqStr', 'ReqDex', 'ReqInt'];

// PoB comparison variants (calculator removeNodes/addNodes) computed in a few processes instead of one process per
// variant: the variants are split into `concurrency` chunks, each chunk is one ordinary `pob run`. Optional
// node_power lets PoB enumerate unallocated nodes by its own pathDist (shards across the chunks).
// Returns Map(variant id -> result shaped like a pob run result: contract fields of the chunk + variant output).
export function runVariants({ file, scenario = 'sustained', base = {}, variants = [], nodePower = null, concurrency = defaultConcurrency }) {
  const chunks = Math.max(1, Math.min(concurrency, nodePower ? concurrency : Math.ceil(variants.length / 8)));
  const changesList = Array.from({ length: chunks }, (_, i) => {
    const part = variants.filter((_, k) => k % chunks === i);
    const c = { ...base, variant_keys: variantKeys };
    if (part.length) c.variants = part;
    if (nodePower) c.node_power = { ...nodePower, shard: { index: i, count: chunks } };
    return c;
  }).filter(c => c.variants || c.node_power);
  const batch = runBatch({ file, scenario, changesList, concurrency });
  const out = new Map();
  for (const changes of changesList) {
    const r = batch.results.get(canonicalJson(changes));
    if (!r || r.error) throw new Error(`Variant batch failed: ${r?.error ?? 'no result'}`);
    for (const [id, v] of Object.entries(r.variants ?? {})) {
      out.set(id, v.skipped ? { skipped: v.skipped, removed_nodes: v.removed_nodes } : {
        input_sha256: r.input_sha256, calculation_contract_sha256: r.calculation_contract_sha256, engine: r.engine, scenario: r.scenario,
        calculation_id: `${r.calculation_id}#${id}`, output: v.output ?? {}, minion_output: v.minion_output, removed_nodes: v.removed_nodes ? { method: 'pob_misc_calculator_removeNodes', nodes: v.removed_nodes } : undefined,
        added_nodes: v.added_nodes, points: v.points, engine_warnings: r.engine_warnings ?? [], unparsed_item_modifiers: r.unparsed_item_modifiers ?? [], skill_disabled_reason: r.skill_disabled_reason ?? null, variant: true });
    }
  }
  return { results: out, runs: batch.runs, elapsed_ms: batch.elapsed_ms, variants: out.size };
}
// Runner for evaluateCandidates over variants: candidate.changes = { variant: <id> }.
export const variantRunner = vr => changes => {
  const r = vr.results.get(changes.variant);
  if (!r) throw new Error(`Variant ${changes.variant} was not computed`);
  if (r.skipped) throw new Error(`Variant ${changes.variant} skipped: ${r.skipped}`);
  return r;
};

// Runner adapter for evaluateCandidates: returns the precomputed result or throws its error.
export function batchRunner(batch) {
  return changes => {
    const r = batch.results.get(canonicalJson(changes));
    if (!r) throw new Error('Candidate was not part of the batch');
    if (r.error) throw new Error(r.error);
    return r;
  };
}
