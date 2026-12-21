import fs from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';

// A synchronous task owns this scope; unrelated CLI calls and worker threads do not inherit it.
const scope = new AsyncLocalStorage();
export const currentCalculationControl = () => scope.getStore();
export const withCalculationControl = (control, work) => scope.run(control, work);
export const BOUNDED_POWER_DIST = 6, BOUNDED_POWER_COST = 14; // the variants of the same request are part of this price
export function calculationCost(changes = {}) {
  // node_power enumerates inside Lua. With a small radius its size is known (measured: radius 5 = about 160 comparisons
  // in one process, the time of 10-15 ordinary calculations); a wider one stays unbounded and is refused.
  const power = changes.node_power;
  if (power && power.max_dist <= BOUNDED_POWER_DIST) return 1 + BOUNDED_POWER_COST;
  if (power) throw Object.assign(Error('unbounded_node_power_omitted'), { stopped:true });
  return 1 + (changes.variants?.length ?? 0);
}
export function calculationControl({ limit, used = 0, stopped = () => false, stopFile = null, wallTimeMs = null, save = () => {}, now = Date.now }) {
  const deadline = wallTimeMs == null ? null : now() + wallTimeMs;
  const observations={cache_hits:0,engine_results:0,errors:0};
  let reason = null;
  const halt = why => { reason ??= why; throw Object.assign(Error(reason), { stopped:true }); };
  function boundary() {
    if (reason) halt(reason);
    if (stopped() || stopFile && fs.existsSync(stopFile)) halt('stop_requested');
    if (deadline != null && now() >= deadline) halt('wall_time_limit');
  }
  return {
    observe(r) {
      if(!r||r.error)observations.errors++;
      else if(r.cache_hit===true)observations.cache_hits++;
      else if(r.cache_hit===false)observations.engine_results++;
    },
    get observations(){return {...observations};},
    get used() { return used; }, get reason() { return reason; },
    boundary,
    reserve(changesList) {
      boundary();
      let count;
      try { count = changesList.reduce((n, changes) => n + calculationCost(changes), 0); }
      catch (e) { if (e.stopped) halt(e.message); throw e; }
      if (used + count > limit) halt('calculation_limit');
      used += count;
      // Persist before dispatch, including cache lookups. Crashes never refund reserved work.
      save(used);
    },
    timeout(value) { boundary(); return deadline == null ? value : Math.max(1, Math.min(value, deadline - now())); },
    transport() { boundary(); return { deadline, stopFile }; }
  };
}

// No-progress is measured only across completed architectures with verified feasible metrics.
// A new non-dominated vector is progress; unknown/rejected/error results cannot reset the counter.
// A job that spent nothing on the question (not_evaluated: below its minimum share; error) is not evidence of no
// progress, and the first passed result counts even when its metrics are unknown (S1 scoreboard: champion stopped at
// 131/160 after a passed Boneshatter with boss_dps null and three seeds below their minimum).
export function architectureProgress(state, result, limit = 8) {
  if (result?.status === 'not_evaluated' || result?.status === 'error') return (state.stale ?? 0) >= limit;
  const keys = ['boss_dps','ehp','weakest_max_hit'];
  const vector = keys.map(k => result?.metrics?.[k]);
  const known = result?.status === 'passed' && vector.every(x => Number.isFinite(x));
  const dominates = (a,b) => a.every((x,i) => x >= b[i]);
  state.front ??= [];
  const improved = (known && !state.front.some(v => dominates(v,vector))) || (result?.status === 'passed' && !known && !state.front.length && !state.firstPassed);
  if (result?.status === 'passed') state.firstPassed = true;
  if (improved) state.front = [...state.front.filter(v => !dominates(vector,v)),vector];
  state.stale = improved ? 0 : (state.stale ?? 0) + 1;
  return state.stale >= limit;
}
