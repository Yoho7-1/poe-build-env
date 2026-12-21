// Delivery helpers for a generated prototype (plan revision 4): unique price lines matched to the variant named by the
// item text (a lower bound beside the strict ledger), Divine rate, request budget in chaos and the standard T16
// map boss / rare encounter summary. Nothing here is a confirmed price.
import { createRequire } from 'node:module';
const requireModule = createRequire(import.meta.url);
const round = (v, d = 0) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const finite = Number.isFinite;

export function variantTokens(label) { return String(label ?? '').split(/[^A-Za-z0-9]+/).filter(t => /^\d+$/.test(t) || t.length > 2); }
// Lines of one unique -> the variant whose label tokens all occur as words in the item text (exactly one), else the
// cheapest line (a lower bound). Returns {chaos, class: unique_variant_match|unique_floor, variant}.
export function pickUniqueLine(lines, text = '') {
  if (!lines.length) return null;
  const body = String(text).split(/\r?\n/).filter(l => !/^[A-Za-z ]+:\s/.test(l)).join(' '); // drop PoB header lines (Implicits: 2, LevelReq: 44)
  const words = new Set(body.split(/[^A-Za-z0-9]+/).filter(Boolean).map(w => w.toLowerCase()));
  const labelled = lines.filter(l => l.variant?.variant);
  const hits = labelled.filter(l => { const t = variantTokens(l.variant.variant); return t.length && t.every(x => words.has(x.toLowerCase())); });
  if (hits.length === 1 && labelled.length > 1) return { chaos: hits[0].chaos, class: 'unique_variant_match', variant: hits[0].variant.variant };
  const pool = hits.length > 1 ? hits : lines, min = pool.reduce((m, l) => l.chaos < m.chaos ? l : m, pool[0]);
  return { chaos: min.chaos, class: 'unique_floor', variant: min.variant?.variant ?? null };
}
export function uniqueFloorLookup() {
  const { openPriceDb, latestSnapshots, UNIQUE_CATEGORIES } = requireModule('./prices-model.mjs');
  const db = openPriceDb(), snaps = latestSnapshots(db);
  const ids = UNIQUE_CATEGORIES.map(c => snaps.get(c)?.id).filter(Boolean);
  const stmt = ids.length ? db.prepare(`SELECT chaos, variant_json FROM prices WHERE name=? COLLATE NOCASE AND snapshot_id IN (${ids.map(() => '?').join(',')})`) : null;
  const cache = new Map();
  const lines = name => {
    if (!cache.has(name)) { let rows = stmt.all(name, ...ids); if (!rows.length && /^Foulborn /i.test(name)) rows = stmt.all(name.replace(/^Foulborn /i, ''), ...ids); cache.set(name, rows.map(r => ({ chaos: r.chaos, variant: JSON.parse(r.variant_json) }))); }
    return cache.get(name);
  };
  const pick = (name, text = '') => !stmt || !name ? null : pickUniqueLine(lines(name), text);
  return { pick, floor: (name, text) => pick(name, text)?.chaos ?? null, close: () => db.close?.() };
}
export const itemTitle = text => { const l = String(text ?? '').split(/\r?\n/).map(x => x.trim()).filter(Boolean); const i = l.findIndex(x => /^Rarity:/i.test(x)); return i >= 0 ? l[i + 1] ?? null : null; };

export function budgetChaos(request) {
  const b = request.budget;
  if (!b || !finite(b.amount)) return { chaos: null, rule: 'no budget' };
  const { budgetInChaos } = requireModule('./design-variants.mjs');
  const { openPriceDb, priceContext } = requireModule('./prices-model.mjs');
  const db = openPriceDb();
  try { const r = budgetInChaos(b, priceContext({ db })); return { chaos: r?.chaos ?? null, rate: r?.rate ?? null, rule: r?.rule ?? r?.rate_source ?? null, currency: r?.currency ?? b.currency }; }
  finally { db.close?.(); }
}
export function divineRate() { return budgetChaos({ budget: { amount: 1, currency: 'divine' } }).chaos; }

// ---------- verification by PoB (same encounters as the generator) ----------
export function encounterSummary(c, { mapTier = 16, concurrency = 2 } = {}) {
  const { analyzeEncounter } = requireModule('./analysis-encounter.mjs');
  const boss = analyzeEncounter({ file: c.xml, spec: { enemy: 'map_boss', tier: mapTier, mods: [] }, concurrency });
  const rare = analyzeEncounter({ file: c.xml, spec: { enemy: 'rare', tier: mapTier, mods: [] }, concurrency });
  const hits = Object.values(rare.defence?.max_hit ?? {}).filter(finite);
  return { map_tier: mapTier, boss_dps: round(boss.damage?.best_dps), rare_dps: round(rare.damage?.best_dps), dps_scope: boss.damage?.scope ?? null,
    boss_ttk_s: boss.damage?.time_to_kill_s ?? null, weakest_max_hit: hits.length ? round(Math.min(...hits)) : null, weakest_type: rare.defence?.weakest_type ?? null,
    hits_to_die_rare: rare.defence?.hits_to_die ?? null, ehp: rare.defence?.ehp ?? null, life: rare.defence?.pool?.life ?? null, energy_shield: rare.defence?.pool?.energy_shield ?? null,
    resists: rare.defence?.resists ?? null, mana_sustain: rare.defence?.mana?.sustain ?? null, engine_warnings: [...new Set([...(boss.engine_warnings ?? []), ...(rare.engine_warnings ?? [])])].slice(0, 5) };
}

