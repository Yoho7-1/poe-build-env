import fs from 'node:fs';
import { atomicJson, readJson } from './workspace.mjs';

// Reserve before work: a process crash must not refund an unknown amount of PoB work.
// The owning job checks the runtime/model fingerprint before opening this journal.
export function generationCheckpoint(file, budgets, { stopped = () => false, wallTimeMs = null } = {}) {
  const state = fs.existsSync(file) ? readJson(file) : { schema: 'poe-generation-checkpoint/1', steps: {}, used: budgets.map(b => b.used), best_verified: [] };
  if (state.schema !== 'poe-generation-checkpoint/1' || state.used.length !== budgets.length) throw Error('Invalid generation checkpoint');
  budgets.forEach((b, i) => { b.used = state.used[i]; });
  const started = Date.now();
  const save = () => atomicJson(file, state);
  function boundary() {
    const reason = stopped() ? 'stop_requested' : wallTimeMs != null && Date.now() - started >= wallTimeMs ? 'wall_time_limit' : null;
    if (reason) { save(); throw Object.assign(Error(reason), { stopped: true }); }
  }
  return {
    state, boundary, flush:save,
    engineUsed: state.engine_used ?? state.used.reduce((a,b) => a+b,0),
    chargeEngine(used) { state.engine_used = used; state.used = budgets.map(b => b.used); save(); },
    progress: state.progress ??= {},
    step(key, reserve, work) {
      boundary();
      const prior = state.steps[key];
      if (prior?.status === 'done') return structuredClone(prior.value);
      // Unfinished work is explicitly omitted, never labelled verified or silently retried.
      if (prior?.status === 'running') return null;
      state.steps[key] = { status: 'running' };
      state.used = budgets.map((b, i) => b.used + (state.engine_used == null ? Math.min(b.left(), reserve[i] ?? 0) : 0));
      save();
      const value = work();
      state.steps[key] = { status: 'done', value: structuredClone(value) };
      state.used = budgets.map(b => b.used);
      if (key.startsWith('final:')) state.best_verified = Object.entries(state.steps)
        .filter(([k, s]) => k.startsWith('final:') && s.status === 'done' && s.value?.status === 'passed')
        .map(([, s]) => ({ id:s.value.id, xml:s.value.xml, calculation_id:s.value.calculation_id, metrics:s.value.metrics }));
      save();
      boundary();
      return value;
    },
    verified(results) {
      state.best_verified = results.filter(r => r.status === 'passed').map(r => ({ id: r.id, xml: r.xml, calculation_id: r.calculation_id, metrics: r.metrics }));
      save();
    }
  };
}
