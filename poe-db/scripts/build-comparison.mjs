import { canonicalJson } from './analysis-core.mjs';

// Frozen development protocol: exact equality, no inferred normalization or tolerances.
export const COMPARISON_PROTOCOL = Object.freeze({ version: 1, minimum_cohort: 8,
  axes: ['dps', 'ehp', 'Physical', 'Fire', 'Cold', 'Lightning', 'Chaos', 'mana'],
  note: 'Conditional PoB estimates; no gameplay, utility or equal-budget claim without evidence.' });
const known = x => x !== null && x !== undefined;
export function comparisonEligibility(a, b) {
  const reasons = [], unknown = [];
  const check = (key, x, y) => {
    if (!known(x) || !known(y)) unknown.push(key);
    else if (canonicalJson(x) !== canonicalJson(y)) reasons.push(key);
  };
  check('main_skill', a.features?.main_skill, b.features?.main_skill);
  check('damage_scope', a.damage?.scope, b.damage?.scope);
  check('dps_basis', a.damage?.dps_basis, b.damage?.dps_basis);
  check('level', a.identity?.level, b.identity?.level);
  check('points', a.tree?.points?.passive, b.tree?.points?.passive);
  // Labels and the partial assumptions array are insufficient to prove equal conditions.
  for (const k of ['patch', 'engine', 'scenario_hash', 'provider_contract_hash', 'gem_policy', 'action_scope'])
    check(k, a.comparison_contract?.[k], b.comparison_contract?.[k]);
  for (const [side, card] of [['candidate',a],['reference',b]]) {
    if (card.comparison_contract?.replay_verified !== true) unknown.push(side + '_exact_xml_replay');
  }
  const ca = a.comparison_contract, cb = b.comparison_contract;
  const priced = ca?.budget_verified === true && cb?.budget_verified === true;
  if (priced) for (const k of ['budget', 'market', 'price_date', 'availability_policy']) check(k, ca[k], cb[k]);
  const status = reasons.length ? 'not_comparable' : unknown.length ? 'unknown' : 'eligible';
  return { protocol: COMPARISON_PROTOCOL.version, status, reasons, unknown,
    slice: priced ? 'equal_budget' : 'conditional_unpriced', equal_budget: status === 'eligible' && priced };
}
const values = c => ({ dps: c.damage?.effective_dps, ehp: c.defense?.ehp,
  ...c.defense?.max_hit, mana: c.resources?.mana_sustain_per_second });
export function compareStrength(candidate, references) {
  const seen = new Set(), excluded = [], eligible = [];
  for (const r of references) {
    const hash = r.identity?.pob_sha256;
    if (!hash || hash === candidate.identity?.pob_sha256 || seen.has(hash)) {
      excluded.push({ file: r.identity?.file ?? null, status: 'excluded', reasons: [!hash ? 'missing_xml_identity' : 'duplicate_or_self'] }); continue;
    }
    seen.add(hash);
    const e = comparisonEligibility(candidate, r);
    if (e.status !== 'eligible') excluded.push({ file: r.identity?.file ?? null, ...e });
    else eligible.push({ card: r, eligibility: e });
  }
  const cv = values(candidate);
  const slices = Object.fromEntries(['equal_budget', 'conditional_unpriced'].map(slice => {
    const rows = eligible.filter(x => x.eligibility.slice === slice);
    const axes = Object.fromEntries(COMPARISON_PROTOCOL.axes.map(axis => {
      const v = cv[axis], refs = rows.map(x => values(x.card)[axis]).filter(Number.isFinite).sort((a,b) => a-b);
      const n = refs.length, median = n ? (refs[Math.floor((n-1)/2)] + refs[Math.floor(n/2)])/2 : null;
      return [axis, { value: Number.isFinite(v) ? v : null, n, reference_median: median,
        delta: Number.isFinite(v) && median != null ? v - median : null,
        percentile: Number.isFinite(v) && n >= COMPARISON_PROTOCOL.minimum_cohort ? 100 * (refs.filter(x=>x<v).length + refs.filter(x=>x===v).length/2)/n : null }];
    }));
    return [slice, { count: rows.length, small_cohort: rows.length < COMPARISON_PROTOCOL.minimum_cohort, axes }];
  }));
  return { protocol: COMPARISON_PROTOCOL, slices, excluded, caveat: 'XML deduplication does not establish independent families. EHP and resource deltas depend on verified conditions; no aggregate winner.' };
}
