// Calculation budget of the scratch generator (plan revision 6, stage 2). Two pure decisions:
//  1. how one prototype's share is split between its steps. Every step has a guaranteed minimum and a share of the rest;
//     the sum is exactly the prototype's share, so an early step cannot starve a later one. A step may use everything
//     except what later steps are guaranteed, so unused calculations move forward.
//  2. how the generation budget is split between architectures: a cheap evaluation of several, then the rest for the
//     best one, instead of equal shares that are too small for every one of them.
export const STEPS = [
  { id: 'cluster', min: 6, share: 0.04 }, { id: 'supports', min: 14, share: 0.16 }, { id: 'utility', min: 8, share: 0.06 },
  { id: 'masteries', min: 6, share: 0.06 }, { id: 'jewels', min: 5, share: 0.04 }, { id: 'gear', min: 12, share: 0.11 }, { id: 'repairs', min: 6, share: 0.04 },
  { id: 'reserve', min: 14, share: 0.07 },
  { id: 'kit', min: 18, share: 0.06 }, { id: 'uniques', min: 6, share: 0.05 }, { id: 'keystones', min: 4, share: 0.03 }, { id: 'reservation', min: 4, share: 0.02 }, { id: 'polish', min: 30, share: 0.18 },
  { id: 'mana', min: 24, share: 0.08 }];
export const MIN_PROTOTYPE_CALCS = STEPS.reduce((n, s) => n + s.min, 0);

export function stepPlan(total) {
  const t = Math.max(0, Math.floor(total)), rest = t - MIN_PROTOTYPE_CALCS;
  // Below the sum of minimums every step shrinks in proportion: nothing is guaranteed in full, nothing is dropped.
  const alloc = Object.fromEntries(STEPS.map(s => [s.id, rest >= 0 ? s.min + Math.floor(rest * s.share) : Math.floor(s.min * t / MIN_PROTOTYPE_CALCS)]));
  const later = id => { const i = STEPS.findIndex(s => s.id === id); if (i < 0) throw Error('Unknown budget step ' + id); return STEPS.slice(i + 1).reduce((n, s) => n + alloc[s.id], 0); };
  return { alloc, later, cap: (id, left) => Math.max(0, left - later(id)) };
}

export const TRIAGE_SHARE = 0.15, TRIAGE_MIN_CALCS = 60, TRIAGE_TOTAL_SHARE = 0.5, DEEP_TARGET_CALCS = 400;
// null = equal shares are already large enough (or there is one architecture).
export function triagePlan(total, count) {
  if (count < 2 || total / count >= DEEP_TARGET_CALCS) return null;
  const each = Math.max(TRIAGE_MIN_CALCS, Math.floor(total * TRIAGE_SHARE));
  const evaluated = Math.min(count, Math.max(1, Math.floor(total * TRIAGE_TOTAL_SHARE / each)));
  return evaluated < 2 ? { evaluated: 1, each: Math.floor(total), deep: false } : { evaluated, each, deep: true };
}
// Best of the cheap evaluations: passed first, then the requested metric; failures are not compared by count because
// repairs of the deep run can still close them. null when nothing was calculated.
export function bestTriage(results, metric = 'balanced') {
  const value = r => { const v = r.metrics?.[metric] ?? r.metrics?.balanced; return Number.isFinite(v) ? v : null; };
  return results.filter(r => ['passed', 'rejected'].includes(r.status) && value(r) != null)
    .sort((a, b) => (b.status === 'passed') - (a.status === 'passed') || value(b) - value(a))[0] ?? null;
}
