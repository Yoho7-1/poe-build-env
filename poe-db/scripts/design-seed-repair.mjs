// Bounded repair of a rejected corpus seed before the generator falls back to a weaker prototype (wave 3, package I).
// A seed rejected for one fixable reason (an item unavailable in 3.30, a resource cost that is not sustained, a gem
// whose attribute requirement is unmet, a duplicated Enlighten) is often far stronger than what passes. This module is
// pure: it triages the failure codes of a rejected seed against the move table, builds the candidate moves (PoB change
// sets on the delivered seed XML) and judges one screening run of a move. The caller (design-generate) runs every
// screen through PoB from a counted share of --generation-calcs and passes the chosen XML through the SAME
// finishPrototype gates as any prototype; nothing here passes a gate, and unknown stays unknown.
import { supportCompatible } from './analysis-candidates.mjs';
import { metrics as coreMetrics, resourceModel, selectedDamage } from './analysis-core.mjs';

export const SCHEMA = 'poe-seed-repair/1';
// Failure code -> move families, tried in this order. Supports of the main skill are swapped, never removed (the main
// link keeps its support count; docs/BUILDING.md), so a swap is the only support move.
export const MOVE_TABLE = Object.freeze({
  item_unavailable_in_league: ['item_slot_replacement'],
  // Wave 4 (O): a rare whose legality is fail (cannot exist: affix conflict, too many affixes) in a known slot.
  item_legality_fail: ['item_slot_replacement'],
  duplicate_enlighten: ['drop_duplicate_enlighten'],
  requirements_unmet: ['underlevel_utility_gem', 'drop_utility_gem'],
  mana_not_sustained: ['support_to_cost_support', 'aura_to_clarity', 'main_gem_level_down'],
  cannot_pay_cost: ['support_to_cost_support', 'aura_to_clarity', 'main_gem_level_down'],
  life_cost_not_sustained: ['cost_converter_swap', 'main_gem_level_down'],
  es_cost_not_sustained: ['cost_converter_swap', 'support_to_cost_support', 'main_gem_level_down'],
});
// Order of codes when one seed has several (an item changes stats, so it goes first; resources are judged last).
const CODE_ORDER = ['item_unavailable_in_league', 'item_legality_fail', 'duplicate_enlighten', 'requirements_unmet', 'cannot_pay_cost', 'mana_not_sustained', 'life_cost_not_sustained', 'es_cost_not_sustained'];
// Codes that only restate another failure; they are re-judged by the gates after the repair.
const DERIVED = new Set(['export_not_verified', 'delivery_gate_unconfirmed']);
// Validation failures inside export_not_verified -> the failure code whose repair covers them.
const VALIDATION_CODE = { item_unavailable_in_league: ['item_unavailable_in_league'], item_structural_failure: ['item_legality_fail'], requirements: ['requirements_unmet'],
  resources: ['mana_not_sustained', 'cannot_pay_cost', 'life_cost_not_sustained', 'es_cost_not_sustained'] };
// Support data the moves draw from (gem names; each is checked against the pinned gem table and the main skill types).
export const COST_SUPPORTS = Object.freeze({ mana: ['Lifetap', 'Inspiration', 'Arcane Surge'], other: ['Inspiration', 'Arcane Surge'] });
export const COST_CONVERTERS = Object.freeze(['Lifetap']);
export const DEFAULTS = Object.freeze({ min_ratio: 2, max_seeds: 2, per_seed_calcs: 12, reserve_share: 0.1, reserve_max: 16, finish_calcs: 4, moves_per_code: 4 });

const RESOURCE_CODES = new Set(['mana_not_sustained', 'cannot_pay_cost', 'life_cost_not_sustained', 'es_cost_not_sustained']);
const sustainOf = r => coreMetrics.mana_sustain.read(r?.output ?? {});
const cannotPay = r => { const o = r?.output ?? {}, pool = o.ManaCostPayablePool ?? o.ManaUnreserved; return o.ManaUnreserved < 0 || (pool != null && o.ManaCost != null && pool < o.ManaCost); };
const unmetNames = r => [...new Set((r?.engine_warnings ?? []).map(w => /do not meet the (?:Strength|Dexterity|Intelligence) requirement of (.+?)\.?$/i.exec(w)?.[1]?.trim()).filter(Boolean))];
export const requirementNames = detail => [...new Set(String(detail ?? '').split(/;\s*/).map(s => /requirement of (.+?)\.?$/i.exec(s.trim())?.[1]?.trim()).filter(Boolean))];

// Pure: which failure codes of a rejected seed the table covers, which block a repair, and whether the seed is strong
// enough against the best prototype that passed so far. `best` = { id, value } or null (nothing passed).
export function triageSeed(result, { best = null, priority = 'boss_dps', minRatio = DEFAULTS.min_ratio } = {}) {
  // Wave 4 (O): item_structural_failure is repairable only when every structurally failing item is a legality fail of
  // a known slot (result.item_legality.structural / failed); those slots become synthetic item_legality_fail failures.
  const legality = result?.item_legality ?? {}, structural = legality.structural ?? null;
  const legalityFails = structural?.length && structural.every(i => i.legality_status === 'fail' && i.slot) ? structural.map(i => ({ code: 'item_legality_fail', slot: i.slot, detail: (legality.failed ?? []).find(x => x.slot === i.slot)?.reasons?.join(', ') ?? 'legality fail' })) : [];
  const failures = [...(result?.failures ?? []), ...legalityFails], codes = [...new Set(failures.map(f => f.code))];
  const targets = CODE_ORDER.filter(c => codes.includes(c)), blockers = [];
  for (const f of failures) {
    if (MOVE_TABLE[f.code]) continue;
    if (!DERIVED.has(f.code)) { blockers.push(f.code); continue; }
    if (f.code !== 'export_not_verified') continue;
    let d = null; try { d = JSON.parse(f.detail); } catch { blockers.push('export_not_verified:unparsed'); continue; }
    if ((d.differences ?? []).length) blockers.push('export_not_verified:differences');
    for (const v of d.failures ?? []) if (!(VALIDATION_CODE[v] ?? []).some(c => targets.includes(c))) blockers.push('export_not_verified:' + v);
  }
  const value = result?.metrics?.[priority];
  const strength = { metric: priority, seed: Number.isFinite(value) ? value : null, best: best?.value ?? null, best_id: best?.id ?? null, ratio: null, min_ratio: minRatio };
  if (Number.isFinite(value) && Number.isFinite(best?.value) && best.value > 0) strength.ratio = Math.round(value / best.value * 100) / 100;
  const base = { schema: SCHEMA, prototype: result?.id ?? null, codes, targets, blockers: [...new Set(blockers)], strength, ...(legalityFails.length ? { synthetic_failures: legalityFails } : {}) };
  if (!result?.seed) return { ...base, eligible: false, reason: 'not_a_corpus_seed' };
  if (result.status !== 'rejected') return { ...base, eligible: false, reason: 'not_rejected' };
  if (!targets.length) return { ...base, eligible: false, reason: 'no_repairable_code' };
  if (base.blockers.length) return { ...base, eligible: false, reason: 'unrepairable_codes' };
  if (strength.seed == null) return { ...base, eligible: false, reason: 'metric_unknown' };
  if (strength.best != null && !(strength.seed >= minRatio * strength.best)) return { ...base, eligible: false, reason: 'below_strength_threshold' };
  return { ...base, eligible: true, reason: strength.best == null ? 'no_passing_prototype' : 'stronger_than_best' };
}

// ---------- moves ----------
const byName = gems => { const m = new Map(); for (const g of gems.values()) { const k = `${g.is_support ? 's' : 'a'}:${g.name}`; if (!m.has(k)) m.set(k, g); } return m; };
const released = g => g && g.pob_known !== false && (g.eligibility == null || g.eligibility === 'released_in_client');
const levelOf = g => Math.min(20, g?.natural_max_level ?? 20);
const isAura = g => { const t = new Set(g?.types ?? []); return t.has('Aura') && t.has('HasReservation') && !['Herald', 'Banner', 'Mark', 'Minion', 'CreatesMinion', 'SummonsTotem', 'Damage'].some(x => t.has(x)); };
const replace = (group, gem, spec) => ({ skills: { groups: [{ group, replace_gems: [{ gem, ...spec }] }] } });

// Pure: the main group, its active gem and its enabled supports (index = 1-based position in the group).
export function mainLink(build, gems) {
  const idx = byName(gems), main = build.groups.find(g => g.index === build.main_socket_group) ?? null;
  if (!main) return { main: null, active: null, supports: [] };
  const gemsOf = main.gems.filter(x => x.enabled !== false);
  const active = gemsOf.find(x => idx.has('a:' + x.name)) ?? null;
  return { main, active: active ? { ...active, data: idx.get('a:' + active.name) } : null, supports: gemsOf.filter(x => idx.has('s:' + x.name)).map(x => ({ ...x, data: idx.get('s:' + x.name) })) };
}
// Weakest support first: the shadow probe of the delivered seed (damage without it; higher = removing it costs less).
// Without evidence the order is the link's own, last first.
export function supportsByWeakness(supports, evidence = null) {
  const without = new Map((evidence?.probes ?? []).filter(p => Number.isFinite(p.without?.value)).map(p => [p.name, p.without.value]));
  return [...supports].map((s, k) => ({ s, k, v: without.get(s.name) })).sort((a, b) => (b.v ?? -Infinity) - (a.v ?? -Infinity) || b.k - a.k).map(x => x.s);
}

// Pure: candidate moves for one failure code on the delivered seed build. Each move = { code, move, detail, changes }.
// `itemCandidates(slot)` returns legal-or-unknown replacements for an unavailable item slot (rare-replacement pools).
export function repairMoves({ code, failure = null, build, gems, evidence = null, itemCandidates = () => [], limit = DEFAULTS.moves_per_code }) {
  const families = MOVE_TABLE[code] ?? [], out = [], idx = byName(gems), link = mainLink(build, gems);
  const types = new Set([...(link.active?.data?.types ?? []), ...(link.active?.data?.minion_types ?? [])]);
  const present = new Set(build.groups.flatMap(g => g.gems.filter(x => x.enabled !== false).map(x => x.name)));
  // A support already in the main link is not a candidate; the same gem in another group does not matter.
  const inLink = new Set(link.supports.map(s => s.name));
  const swapCandidates = names => names.map(n => idx.get('s:' + n)).filter(s => released(s) && !inLink.has(s.name) && supportCompatible(s, types, { fromGem: true }).ok);
  for (const family of families) {
    if (family === 'item_slot_replacement' && failure?.slot) {
      for (const c of itemCandidates(failure.slot)) out.push({ code, move: family, detail: { slot: failure.slot, id: c.id, source: c.source, name: c.name ?? null, legality: c.legality, price: c.price ?? null, edits: c.edits ?? null }, changes: { replace_items: [{ slot: failure.slot, text: c.text }] } });
    }
    if (family === 'drop_duplicate_enlighten') {
      for (const g of build.groups.filter(g => !g.source)) {
        const en = g.gems.filter(x => x.enabled !== false && x.name === 'Enlighten');
        if (en.length < 2) continue;
        const keep = [...en].sort((a, b) => b.level - a.level || a.index - b.index)[0];
        const drop = en.filter(x => x !== keep).map(x => x.index);
        out.push({ code, move: family, detail: { group: g.index, slot: g.slot, kept_level: keep.level, removed: drop.length }, changes: { skills: { groups: [{ group: g.index, remove_gems: drop }] } } });
      }
    }
    if (family === 'underlevel_utility_gem' || family === 'drop_utility_gem') {
      for (const name of requirementNames(failure?.detail)) {
        const at = build.groups.filter(g => !g.source && g.index !== build.main_socket_group).flatMap(g => g.gems.filter(x => x.enabled !== false && x.name === name).map(x => ({ g, x })))[0];
        if (!at) continue; // an item requirement (or a main-link gem) has no gem move
        if (family === 'underlevel_utility_gem') for (const level of [16, 10, 1].filter(l => l < at.x.level))
          out.push({ code, move: family, detail: { gem: name, group: at.g.index, from: at.x.level, to: level }, changes: replace(at.g.index, at.x.index, { name, level }) });
        else {
          const rest = at.g.gems.filter(x => x.enabled !== false && x !== at.x).length;
          out.push({ code, move: family, detail: { gem: name, group: at.g.index }, changes: { skills: rest ? { groups: [{ group: at.g.index, remove_gems: [at.x.index] }] } : { groups: [{ group: at.g.index, enabled: false }] } } });
        }
      }
    }
    if (family === 'support_to_cost_support' && link.main && link.supports.length) {
      const weakest = supportsByWeakness(link.supports, evidence)[0];
      const pool = swapCandidates(code === 'mana_not_sustained' || code === 'cannot_pay_cost' ? COST_SUPPORTS.mana : COST_SUPPORTS.other);
      for (const s of pool) out.push({ code, move: family, detail: { replaced: weakest.name, by: s.name, group: link.main.index, basis: evidence?.probes?.length ? 'weakest by shadow probe' : 'last support' }, changes: replace(link.main.index, weakest.index, { name: s.name, level: levelOf(s) }) });
    }
    if (family === 'cost_converter_swap' && link.main) {
      for (const conv of link.supports.filter(s => COST_CONVERTERS.includes(s.name)))
        for (const s of swapCandidates(COST_SUPPORTS.other)) out.push({ code, move: family, detail: { replaced: conv.name, by: s.name, group: link.main.index }, changes: replace(link.main.index, conv.index, { name: s.name, level: levelOf(s) }) });
    }
    if (family === 'aura_to_clarity' && !present.has('Clarity')) {
      const clarity = idx.get('a:Clarity');
      if (released(clarity)) {
        const auras = build.groups.filter(g => !g.source && g.enabled !== false && g.index !== build.main_socket_group)
          .flatMap(g => g.gems.filter(x => x.enabled !== false && isAura(idx.get('a:' + x.name))).map(x => ({ g, x }))).reverse();
        for (const { g, x } of auras.slice(0, 2)) out.push({ code, move: family, detail: { replaced: x.name, group: g.index, slot: g.slot }, changes: replace(g.index, x.index, { name: 'Clarity', level: levelOf(clarity) }) });
      }
    }
    if (family === 'main_gem_level_down' && link.active && link.active.level > 1) {
      const level = Math.max(1, link.active.level - 4);
      out.push({ code, move: family, detail: { gem: link.active.name, from: link.active.level, to: level }, changes: replace(link.main.index, link.active.index, { name: link.active.name, level }) });
    }
  }
  return out.slice(0, limit);
}

// Pure: two change sets on the same XML as one. Items: later slot wins. Gem edits of the same group are concatenated;
// the same gem index edited twice is a conflict (null).
export function mergeChanges(a = {}, b = {}) {
  const out = { ...a, ...b };
  if (a.replace_items || b.replace_items) out.replace_items = [...new Map([...(a.replace_items ?? []), ...(b.replace_items ?? [])].map(x => [x.slot, x])).values()];
  if (a.skills || b.skills) {
    const groups = new Map();
    for (const g of [...(a.skills?.groups ?? []), ...(b.skills?.groups ?? [])]) {
      const cur = groups.get(g.group) ?? { group: g.group };
      const touched = new Set([...(cur.replace_gems ?? []).map(x => x.gem), ...(cur.remove_gems ?? [])]);
      if ([...(g.replace_gems ?? []).map(x => x.gem), ...(g.remove_gems ?? [])].some(i => touched.has(i))) return null;
      const next = { ...cur, ...g };
      for (const k of ['replace_gems', 'remove_gems', 'add_gems']) if (cur[k] || g[k]) next[k] = [...(cur[k] ?? []), ...(g[k] ?? [])];
      groups.set(g.group, next);
    }
    out.skills = { ...(a.skills ?? {}), ...(b.skills ?? {}), groups: [...groups.values()] };
  }
  return out;
}

// Pure: one screening run of a move. The target failure must be gone and no new resource deficit or unmet requirement
// may appear; damage must stay positive. Item legality is judged before the run (candidate pools) and again by the
// finish gates. `before` = the seed's own run-level facts { deficits: Set, unmet: Set }.
export function screenVerdict({ code, run, before = { deficits: new Set(), unmet: new Set() }, targetNames = [] }) {
  const reasons = [];
  if (!run || run.error) return { passed: false, reasons: ['pob_error'], value: null };
  const value = selectedDamage(run).value ?? null;
  if (!(value > 0)) reasons.push('no_damage');
  const m = resourceModel(run.output ?? {}), deficits = new Set(['mana', 'life', 'es'].filter(k => m[k]?.cost_per_s > 0 && m[k].net < 0));
  if ((sustainOf(run) ?? 0) < 0) deficits.add('mana');
  if (cannotPay(run)) deficits.add('cannot_pay');
  const unmet = new Set(unmetNames(run));
  if (code === 'mana_not_sustained' && deficits.has('mana')) reasons.push('target:mana_deficit');
  if (code === 'cannot_pay_cost' && deficits.has('cannot_pay')) reasons.push('target:cannot_pay_cost');
  if (code === 'life_cost_not_sustained' && deficits.has('life')) reasons.push('target:life_deficit');
  if (code === 'es_cost_not_sustained' && deficits.has('es')) reasons.push('target:es_deficit');
  if (code === 'requirements_unmet') for (const n of targetNames) if (unmet.has(n)) reasons.push('target:unmet:' + n);
  for (const d of deficits) if (!before.deficits.has(d) && !reasons.some(r => r.startsWith('target:'))) reasons.push('new_deficit:' + d);
  for (const n of unmet) if (!before.unmet.has(n) && !targetNames.includes(n)) reasons.push('new_unmet:' + n);
  return { passed: reasons.length === 0, reasons, value, mana_sustain: sustainOf(run) ?? null, deficits: [...deficits] };
}
// Run-level facts of the seed before any move (from its delivered run) for screenVerdict.
export function runFacts(run) {
  const m = resourceModel(run?.output ?? {}), deficits = new Set(['mana', 'life', 'es'].filter(k => m[k]?.cost_per_s > 0 && m[k].net < 0));
  if ((sustainOf(run) ?? 0) < 0) deficits.add('mana');
  if (cannotPay(run)) deficits.add('cannot_pay');
  return { deficits, unmet: new Set(unmetNames(run)) };
}
export const isResourceCode = c => RESOURCE_CODES.has(c);
// Repair reserve taken from the generation budget before the architecture jobs (0 when repairs are off).
// Wave 4 (L): the repair reserve is paid by scratch jobs in proportion to their weight; seed jobs get the share they
// would get with no reserve. At 3b a smaller seed share truncated the support probe and cost three tasks their only
// passing prototype. fair(job, left, weightLeft): left = job budget still free (reserve excluded). Without scratch jobs
// seeds still see the reserve in fair(); the caller caps every share by what is actually left.
export function reserveLedger(reserve, jobs) {
  let debt = reserve, scratchWeight = jobs.filter(j => j.kind === 'scratch').reduce((x, j) => x + j.weight, 0);
  return {
    fair(job, left, weightLeft) {
      let f = (left + debt) * job.weight / weightLeft;
      if (job.kind === 'scratch' && scratchWeight > 0) { const paid = debt * job.weight / scratchWeight; f -= paid; debt -= paid; scratchWeight -= job.weight; }
      return f;
    },
    get debt() { return debt; },
  };
}

export function repairReserve(total, options = {}) {
  if (options.enabled === false) return 0;
  const o = { ...DEFAULTS, ...options };
  return Math.max(0, Math.min(o.max_calcs ?? o.reserve_max, Math.floor(total * o.reserve_share)));
}
