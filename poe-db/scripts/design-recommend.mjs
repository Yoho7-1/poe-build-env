// design recommend (roadmap revision 4, phase 1): rank real corpus builds (BuildCards recalculated by the pinned PoB
// for 3.30) against a build request. No engine without --verify; prices are dated poe.ninja lines of the known parts
// (a lower bound: rares and unmatched parts stay unknown, never 0); item legality comes from the kit feasibility check.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { projectRoot, flags, readJson, atomicJson } from './workspace.mjs';
import * as B from './design-blueprint.mjs';
import { cardDirectory } from './build-card.mjs';
import { corpusDirectory } from './corpus.mjs';

export const RECOMMEND_SCHEMA = 'poe-recommend/1';
export const PRICE_INDEX_SCHEMA = 'poe-corpus-price-index/1';
const round = (v, d = 0) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const finite = Number.isFinite;
const rel = f => { const r = path.relative(projectRoot, f); return r.startsWith('..') || path.isAbsolute(r) ? f : r.split(path.sep).join('/'); };

// Main groups that are utility skills: the card's DPS is not the build's damage.
const UTILITY_TAGS = ['movement', 'travel', 'blink'];
const ORIGIN_FACTOR = { '3.30': 1, '3.29': 0.97, '3.28': 0.93 };
export const PRIORITY_WEIGHTS = {
  balanced: { dps: 0.5, ehp: 0.25, max_hit: 0.25, cost: 0 },
  boss_dps: { dps: 0.7, ehp: 0.15, max_hit: 0.15, cost: 0 },
  ehp: { dps: 0.25, ehp: 0.5, max_hit: 0.25, cost: 0 },
  weakest_max_hit: { dps: 0.25, ehp: 0.25, max_hit: 0.5, cost: 0 },
  cost: { dps: 0.35, ehp: 0.15, max_hit: 0.15, cost: 0.35 }
};

// ---------- card facts ----------
export function cardFacts(card, { file = null, xmlDir = path.join(corpusDirectory(), 'xml') } = {}) {
  const f = card.features ?? {}, d = card.damage ?? {}, def = card.defense ?? {}, main = card.skills?.main ?? {};
  const maxHits = Object.values(def.max_hit ?? {}).filter(finite);
  return {
    id: card.identity?.pob_sha256?.slice(0, 16) ?? card.signature, signature: card.signature ?? null,
    file, xml: card.identity?.file ? path.join(xmlDir, card.identity.file) : null,
    skill: main.name ?? f.main_skill ?? null, supports: main.supports ?? [], tags: main.tags ?? [], minion: d.scope === 'minion' || !!main.minion,
    class: f.class ?? null, ascendancy: f.ascendancy ?? null, level: card.identity?.level ?? null,
    form: f.primary_form ?? null, types: d.types ?? {}, parts: d.parts ?? {}, pool: f.defense_pool ?? null, keystones: f.keystones ?? [],
    uniques: [...new Set(f.uniques ?? [])], buttons: card.buttons?.estimate ?? f.buttons ?? null,
    dps: d.effective_dps ?? null, ehp: def.ehp ?? null, weakest_max_hit: maxHits.length ? Math.min(...maxHits) : null, weakest_type: def.weakest_type ?? null,
    life: def.life ?? null, energy_shield: def.energy_shield ?? null, resists: def.resists ?? null,
    mana_sustained: card.resources?.sustained ?? null,
    origin_patch: card.identity?.origin?.origin_patch ?? card.identity?.patch ?? null, source: card.identity?.source ?? null, trust: card.identity?.trust ?? null,
    pob_sha256: card.identity?.pob_sha256 ?? null,
    quality: { engine_warnings: (card.quality?.engine_warnings ?? []).length, unparsed: card.quality?.unparsed_item_modifiers ?? 0, disabled: card.quality?.skill_disabled_reason ?? null },
    config: (card.assumptions ?? []).map(a => a.key)
  };
}
export function loadFacts({ cards = cardDirectory() } = {}) {
  if (!fs.existsSync(cards)) return [];
  return fs.readdirSync(cards).filter(f => f.endsWith('.json')).sort().map(f => cardFacts(readJson(path.join(cards, f)), { file: path.join(cards, f) }));
}

// ---------- request matching ----------
const tagThemes = { minion: 'minion', totem: 'totem', trap: 'trap', mine: 'mine', brand: 'brand', projectile: 'projectile', melee: 'melee', spell: 'spell', attack: 'attack', channelling: 'channelling' };
const DOT_FORMS = ['skill_dot', 'poison', 'bleed', 'ignite', 'decay'];
const TYPE_THEMES = { fire: 'Fire', cold: 'Cold', lightning: 'Lightning', chaos: 'Chaos', physical: 'Physical' };
// true = met, false = not met, null = the card cannot tell (never counted as met).
export function themeMatch(c, theme) {
  if (theme === 'minion') return c.minion; // minion damage scope; a player skill tagged minion (Dark Bargain) is not a summoner
  if (tagThemes[theme]) return c.tags.includes(tagThemes[theme]) || (theme === 'projectile' && c.tags.includes('bow'));
  if (theme === 'damage_over_time') return DOT_FORMS.includes(c.form) || DOT_FORMS.some(k => (c.parts[k] ?? 0) >= 0.3);
  if (['poison', 'bleed', 'ignite'].includes(theme)) return c.form === theme || (c.parts[theme] ?? 0) >= 0.3;
  if (TYPE_THEMES[theme]) return (c.types[TYPE_THEMES[theme]] ?? 0) >= 0.3;
  return null;
}
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export function skillMatch(c, skill) {
  if (!skill) return true;
  const want = norm(skill), have = norm(c.skill);
  return have === want || have.startsWith(want + ' of ') || have.includes(want) || (want.includes(' of ') && want.startsWith(have));
}
const MINIMUM_FACTS = { life: 'life', ehp: 'ehp', weakest_max_hit: 'weakest_max_hit', energy_shield: 'energy_shield' };

export function filterFacts(facts, request, { minLevel = 85, budgetChaos = null, prices = null } = {}) {
  const kept = [], excluded = [];
  const asc = new Set((request.classes ?? []).map(c => c.ascendancy));
  for (const c of facts) {
    const reasons = [];
    if (!finite(c.dps) || c.dps <= 0) reasons.push('no_damage');
    if (c.quality.disabled) reasons.push('main_skill_disabled');
    if (UTILITY_TAGS.some(t => c.tags.includes(t)) && !request.skill) reasons.push('main_skill_is_utility');
    if (!(c.level >= minLevel)) reasons.push('level_below_' + minLevel);
    if (asc.size && !asc.has(c.ascendancy)) reasons.push('ascendancy');
    if (!skillMatch(c, request.skill)) reasons.push('skill');
    for (const t of request.themes ?? []) if (themeMatch(c, t) === false) reasons.push('theme:' + t);
    for (const t of request.avoid_themes ?? []) if (themeMatch(c, t) === true) reasons.push('avoided:' + t);
    if (request.buttons?.max != null && finite(c.buttons) && c.buttons > request.buttons.max) reasons.push('buttons');
    for (const [k, v] of Object.entries(request.minimum_requirements ?? {})) if (MINIMUM_FACTS[k] && finite(v) && finite(c[MINIMUM_FACTS[k]]) && c[MINIMUM_FACTS[k]] < v) reasons.push('minimum:' + k);
    const price = prices?.get(c.pob_sha256);
    const low = price?.estimate_low_chaos ?? price?.known_chaos;
    if (finite(budgetChaos) && finite(low) && low > budgetChaos) reasons.push('known_parts_over_budget');
    (reasons.length ? excluded : kept).push(reasons.length ? { id: c.id, skill: c.skill, ascendancy: c.ascendancy, reasons } : c);
  }
  return { kept, excluded };
}

// ---------- scoring ----------
// Percentile of each metric within the population (all usable cards), so a score is stable across requests.
export function percentiles(values) {
  const sorted = values.filter(finite).sort((a, b) => a - b);
  return v => {
    if (!finite(v) || !sorted.length) return null;
    let lo = 0, hi = sorted.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (sorted[m] < v) lo = m + 1; else hi = m; }
    let up = lo; while (up < sorted.length && sorted[up] === v) up++;
    return ((lo + up) / 2) / sorted.length;
  };
}
export function scoreFacts(rows, population, { priority = 'balanced', prices = null } = {}) {
  const w = PRIORITY_WEIGHTS[priority] ?? PRIORITY_WEIGHTS.balanced;
  const pct = { dps: percentiles(population.map(c => c.dps)), ehp: percentiles(population.map(c => c.ehp)), max_hit: percentiles(population.map(c => c.weakest_max_hit)),
    cost: percentiles(population.map(c => { const p = prices?.get(c.pob_sha256); return p?.estimate_low_chaos ?? p?.known_chaos; })) };
  return rows.map(c => {
    const price = prices?.get(c.pob_sha256) ?? null;
    const parts = { dps: pct.dps(c.dps), ehp: pct.ehp(c.ehp), max_hit: pct.max_hit(c.weakest_max_hit), cost: price && finite(price.estimate_low_chaos ?? price.known_chaos) ? 1 - pct.cost(price.estimate_low_chaos ?? price.known_chaos) : null };
    let total = 0, weight = 0;
    for (const k of Object.keys(w)) if (w[k] > 0) { weight += w[k]; total += w[k] * (parts[k] ?? 0); }
    const penalties = [];
    const origin = ORIGIN_FACTOR[c.origin_patch] ?? 0.9; if (origin < 1) penalties.push({ reason: 'migrated_from_' + c.origin_patch, factor: origin });
    if (c.mana_sustained === false) penalties.push({ reason: 'mana_not_sustained', factor: 0.9 });
    if (c.quality.unparsed > 20) penalties.push({ reason: 'many_unparsed_item_lines', factor: 0.95 });
    if (c.level < 90) penalties.push({ reason: 'level_below_90', factor: 0.95 });
    const fail = price?.legality?.fail ?? 0;
    if (fail) penalties.push({ reason: 'illegal_items_in_3_30', factor: Math.max(0.8, 1 - 0.04 * fail) });
    const score = (weight ? total / weight : 0) * penalties.reduce((p, x) => p * x.factor, 1);
    return { ...c, score: round(score, 4), score_parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, round(v, 3)])), penalties };
  }).sort((a, b) => b.score - a.score || (b.dps ?? 0) - (a.dps ?? 0));
}
// One build per archetype (main skill + ascendancy), at most perSkill per main skill.
export function diversify(rows, { perArchetype = 1, perSkill = 2 } = {}) {
  const arch = new Map(), skill = new Map(), out = [];
  for (const r of rows) {
    const a = norm(r.skill) + '|' + r.ascendancy, s = norm(r.skill);
    if ((arch.get(a) ?? 0) >= perArchetype || (skill.get(s) ?? 0) >= perSkill) continue;
    arch.set(a, (arch.get(a) ?? 0) + 1); skill.set(s, (skill.get(s) ?? 0) + 1); out.push(r);
  }
  return out;
}

// ---------- price and legality index of the corpus ----------
export const priceIndexFile = () => path.join(corpusDirectory(), 'price-index.json');
function snapshotKey() {
  const { openPriceDb, latestSnapshots } = requireModule('./prices-model.mjs');
  const db = openPriceDb();
  try { return createHash('sha256').update(JSON.stringify([...latestSnapshots(db).values()].map(s => s.id).sort())).digest('hex').slice(0, 16); }
  finally { db.close?.(); }
}
import { createRequire } from 'node:module';
const requireModule = createRequire(import.meta.url);
// Cheapest dated poe.ninja line of a unique by name over the latest unique snapshots: a lower bound (variant,
// corruption and anoint unresolved), class unique_floor, never a confirmed price.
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
const groupNames = list => list.sort((a, b) => b.chaos - a.chaos).reduce((acc, u) => { const x = acc.find(a => a.name === u.name); if (x) x.count++; else acc.push({ ...u, count: 1 }); return acc; }, []);
export function priceRow(xml, { kitManifest, quoteKit }, floors = null) {
  const m = kitManifest(xml), q = quoteKit(m, null, { craft: false });
  const rows = q.rows ?? q.components ?? [];
  const confirmed = rows.filter(r => r.cost_class === 'market_snapshot_confirmed' && !['gem', 'gem_quality'].includes(r.kind) && r.quote)
    .map(r => ({ name: itemTitle(r.description) ?? String(r.description ?? r.id).split('\n')[0], chaos: round(r.quote.high), class: 'market_snapshot_confirmed' }));
  const floored = [];
  for (const r of rows) if (r.cost_class === 'unknown' && /Rarity: UNIQUE/i.test(r.description ?? '')) { const name = itemTitle(r.description), c = floors?.pick(name, r.description); if (Number.isFinite(c?.chaos)) floored.push({ name, chaos: round(c.chaos * (r.quantity ?? 1)), class: c.class }); }
  const floorSum = floored.reduce((a, x) => a + x.chaos, 0), known = q.exact_chaos?.high ?? null;
  const items = m.feasibility?.items ?? [];
  return {
    known_chaos: round(known), unique_floor_chaos: round(floorSum), estimate_low_chaos: Number.isFinite(known) ? round(known + floorSum) : null,
    unknown_parts: (q.unknown?.length ?? 0) - floored.length,
    rares: rows.filter(r => /Rarity: RARE/i.test(r.description ?? '')).length,
    top_priced: groupNames([...confirmed, ...floored]).slice(0, 6),
    legality: { status: m.feasibility?.status ?? 'unknown', fail: items.filter(i => i.status === 'fail').length, unknown: items.filter(i => i.status === 'unknown').length }
  };
}
export function priceIndex(facts, { rebuild = false, file = priceIndexFile(), log = () => {} } = {}) {
  const key = snapshotKey();
  let index = fs.existsSync(file) && !rebuild ? readJson(file) : null;
  if (!index || index.schema !== PRICE_INDEX_SCHEMA || index.row_version !== 5 || index.snapshot_key !== key) index = { schema: PRICE_INDEX_SCHEMA, row_version: 5, snapshot_key: key, built_at: null, rows: {} };
  const missing = facts.filter(c => c.pob_sha256 && !index.rows[c.pob_sha256] && c.xml && fs.existsSync(c.xml));
  if (missing.length) {
    const ledger = requireModule('./price-ledger.mjs'), floors = uniqueFloorLookup();
    let n = 0;
    for (const c of missing) {
      try { index.rows[c.pob_sha256] = priceRow(c.xml, ledger, floors); }
      catch (e) { index.rows[c.pob_sha256] = { error: String(e.message).slice(0, 200), known_chaos: null, legality: { status: 'unknown', fail: 0, unknown: 0 } }; }
      if (++n % 50 === 0) log(`price index ${n}/${missing.length}`);
    }
    floors.close();
    index.built_at = new Date().toISOString();
    atomicJson(file, index);
  }
  return { map: new Map(Object.entries(index.rows)), snapshot_key: key, added: missing.length };
}

// ---------- budget ----------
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
export function verifyRow(c, { mapTier = 16, concurrency = 2 } = {}) {
  const { analyzeEncounter } = requireModule('./analysis-encounter.mjs');
  const boss = analyzeEncounter({ file: c.xml, spec: { enemy: 'map_boss', tier: mapTier, mods: [] }, concurrency });
  const rare = analyzeEncounter({ file: c.xml, spec: { enemy: 'rare', tier: mapTier, mods: [] }, concurrency });
  const hits = Object.values(rare.defence?.max_hit ?? {}).filter(finite);
  return { map_tier: mapTier, boss_dps: round(boss.damage?.best_dps), rare_dps: round(rare.damage?.best_dps), dps_scope: boss.damage?.scope ?? null,
    boss_ttk_s: boss.damage?.time_to_kill_s ?? null, weakest_max_hit: hits.length ? round(Math.min(...hits)) : null, weakest_type: rare.defence?.weakest_type ?? null,
    hits_to_die_rare: rare.defence?.hits_to_die ?? null, ehp: rare.defence?.ehp ?? null, life: rare.defence?.pool?.life ?? null, energy_shield: rare.defence?.pool?.energy_shield ?? null,
    resists: rare.defence?.resists ?? null, mana_sustain: rare.defence?.mana?.sustain ?? null, engine_warnings: [...new Set([...(boss.engine_warnings ?? []), ...(rare.engine_warnings ?? [])])].slice(0, 5) };
}

// ---------- main ----------
export function requestFromOptions(options) {
  let request;
  if (options.request) request = readJson(path.resolve(options.request));
  else if (options.text) request = B.requestFromProfile({ profile: { preferred_skills: [options.text], disliked_mechanics: options.avoid ? [options.avoid] : [] } }, { mapTier: options['map-tier'] ? Number(options['map-tier']) : null });
  else request = B.requestFromProfile({ profile: {} }, { mapTier: options['map-tier'] ? Number(options['map-tier']) : null });
  if (options.ascendancy) request.classes = options.ascendancy.split(',').map(a => ({ ascendancy: a.trim() }));
  if (options.themes) request.themes = options.themes.split(',').map(s => s.trim()).filter(Boolean);
  if (options.avoid && !options.text) request.avoid_themes = options.avoid.split(',').map(s => s.trim()).filter(Boolean);
  if (options.skill) request.skill = options.skill;
  if (options.text && !request.skill) request.text = options.text;
  if (options['max-buttons']) request.buttons = { ...(request.buttons ?? {}), max: Number(options['max-buttons']) };
  if (options.budget) { const { parseBudget } = requireModule('./design-variants.mjs'); request.budget = parseBudget(options.budget); }
  if (options.priority) request.preferences = { ...(request.preferences ?? {}), priority: options.priority };
  const mins = {};
  for (const k of ['life', 'ehp', 'weakest-max-hit']) if (options['min-' + k]) mins[k.replace(/-/g, '_')] = Number(options['min-' + k]);
  if (Object.keys(mins).length) request.minimum_requirements = { ...(request.minimum_requirements ?? {}), ...mins };
  return B.validateRequest(request);
}

// Longest corpus main-skill base name (transfigured suffix "of X" dropped) that occurs as whole words in the text.
export function skillInText(text, facts) {
  const t = ' ' + norm(text) + ' ';
  const names = [...new Set(facts.flatMap(c => [c.skill, String(c.skill ?? '').split(' of ')[0]]).filter(Boolean))];
  const hits = names.filter(n => norm(n).length > 2 && t.includes(' ' + norm(n) + ' ')).sort((a, b) => b.length - a.length);
  return hits[0] ?? null;
}
export function recommend({ request, limit = 8, verify = 0, minLevel = 85, perSkill = 2, cards = cardDirectory(), rebuild = false, log = () => {}, concurrency = 2 } = {}) {
  const facts = loadFacts({ cards });
  if (!facts.length) throw Error('Corpus is empty: add builds with corpus add-url/add-list (research/lab/cards)');
  if (!request.skill && request.text) {
    const named = skillInText(request.text, facts);
    if (named) { request.skill = named; request.assumptions = [...(request.assumptions ?? []), `skill "${named}" read from the request text`]; }
  }
  const prices = priceIndex(facts, { rebuild, log });
  const budget = budgetChaos(request);
  const usable = filterFacts(facts, { classes: [], themes: [], avoid_themes: [], skill: null }, { minLevel }).kept; // population of the percentiles: every usable card
  const { kept, excluded } = filterFacts(facts, request, { minLevel, budgetChaos: budget.chaos, prices: prices.map });
  const priority = request.preferences?.priority ?? (budget.chaos != null ? 'cost' : 'balanced');
  const scored = diversify(scoreFacts(kept, usable.length ? usable : facts, { priority, prices: prices.map }), { perSkill });
  const top = scored.slice(0, limit);
  const rate = divineRate();
  const rows = top.map((c, i) => {
    const p = prices.map.get(c.pob_sha256) ?? null;
    const caveats = [];
    if (c.origin_patch !== '3.30') caveats.push(`built for ${c.origin_patch}, tree migrated to 3.30 by PoB; item texts are the author's`);
    if (p?.legality?.fail) caveats.push(`${p.legality.fail} item(s) cannot exist in 3.30 as written: replace (design deliver / workflow legalizes)`);
    if (p?.unknown_parts) caveats.push(`${p.unknown_parts} part(s) without a dated price (rares, crafted flasks, unmatched): cost is a lower bound`);
    if (c.config.length) caveats.push('author config enables: ' + c.config.slice(0, 6).join(', ') + (c.config.length > 6 ? ', ...' : ''));
    if (c.mana_sustained === false) caveats.push('mana not sustained in the card scenario');
    const themes = (request.themes ?? []).map(t => [t, themeMatch(c, t)]);
    return {
      rank: i + 1, card: c.id, skill: c.skill, ascendancy: c.ascendancy, class: c.class, level: c.level, score: c.score, score_parts: c.score_parts,
      penalties: c.penalties.map(p => p.reason), form: c.form, pool: c.pool, keystones: c.keystones, supports: c.supports,
      metrics: { card_dps: round(c.dps), ehp: round(c.ehp), weakest_max_hit: round(c.weakest_max_hit), weakest_type: c.weakest_type, life: c.life, energy_shield: c.energy_shield, buttons: c.buttons },
      price: p ? { low_chaos: p.estimate_low_chaos ?? p.known_chaos, low_divine: finite(rate) && finite(p.estimate_low_chaos ?? p.known_chaos) ? round((p.estimate_low_chaos ?? p.known_chaos) / rate, 1) : null, confirmed_chaos: p.known_chaos, unique_floor_chaos: p.unique_floor_chaos ?? null, unpriced_parts: p.unknown_parts, rares: p.rares ?? null, top_priced: p.top_priced, basis: 'lower bound: confirmed poe.ninja rows + cheapest line of unconfirmed uniques (unique_floor); rares and crafted parts unpriced' } : null,
      legality: p?.legality ?? null,
      fit: { themes_met: themes.filter(([, v]) => v === true).map(([t]) => t), themes_unknown: themes.filter(([, v]) => v == null).map(([t]) => t) },
      uniques: c.uniques.slice(0, 12), source: c.source, xml: c.xml ? rel(c.xml) : null, caveats, verified: null
    };
  });
  for (const r of rows.slice(0, verify)) {
    const c = top[r.rank - 1];
    try {
      r.verified = verifyRow(c, { mapTier: request.map_tier ?? 16, concurrency });
      if (finite(r.verified.boss_dps) && finite(c.dps) && r.verified.boss_dps < 0.25 * c.dps) r.caveats.push('boss DPS under the standard encounter is < 25% of the card DPS (author config is optimistic)');
    } catch (e) { r.verified = { error: String(e.message).slice(0, 200) }; }
    log(`verified ${r.rank}/${verify}: ${r.skill} ${r.ascendancy}`);
  }
  if (verify > 0) rerankVerified(rows, PRIORITY_WEIGHTS[priority] ?? PRIORITY_WEIGHTS.balanced);
  const byReason = {};
  for (const e of excluded) for (const r of e.reasons) byReason[r] = (byReason[r] ?? 0) + 1;
  // Too few exact matches: nearest relaxed requests (unverified), so the user sees what the corpus does hold.
  const alternatives = [];
  if (rows.length < Math.min(3, limit)) {
    const relaxations = [];
    if (request.skill && (request.classes ?? []).length) relaxations.push(['same_skill_any_ascendancy', { ...request, classes: [] }]);
    if (request.skill) relaxations.push(['same_ascendancy_any_skill', { ...request, skill: null }]);
    else if ((request.themes ?? []).length) relaxations.push(['without_themes', { ...request, themes: [] }]);
    for (const [relax, r] of relaxations) {
      const k = filterFacts(facts, r, { minLevel, budgetChaos: budget.chaos, prices: prices.map }).kept.filter(c => !top.some(t => t.id === c.id));
      for (const c of diversify(scoreFacts(k, usable.length ? usable : facts, { priority, prices: prices.map }), { perSkill }).slice(0, 3)) {
        const p = prices.map.get(c.pob_sha256);
        alternatives.push({ relax, card: c.id, skill: c.skill, ascendancy: c.ascendancy, score: c.score, card_dps: round(c.dps), ehp: round(c.ehp), weakest_max_hit: round(c.weakest_max_hit),
          low_divine: finite(rate) && finite(p?.estimate_low_chaos ?? p?.known_chaos) ? round((p.estimate_low_chaos ?? p.known_chaos) / rate, 1) : null, source: c.source });
      }
    }
  }
  return {
    schema: RECOMMEND_SCHEMA, generated_at: new Date().toISOString(),
    request: { classes: (request.classes ?? []).map(c => c.ascendancy), skill: request.skill ?? null, themes: request.themes, avoid_themes: request.avoid_themes, buttons_max: request.buttons?.max ?? null,
      minimum_requirements: request.minimum_requirements, budget: request.budget, map_tier: request.map_tier, priority, assumptions: request.assumptions },
    budget: { ...budget, divine_chaos: rate },
    population: { cards: facts.length, usable: usable.length, matching: kept.length, archetypes: scored.length, excluded_by_reason: byReason },
    price_index: { snapshot_key: prices.snapshot_key, added: prices.added },
    recommendations: rows,
    ...(alternatives.length || rows.length < Math.min(3, limit) ? { alternatives, generation: 'design candidates --request <req.json>; design workflow --request <req.json> --out <dir> builds a new prototype when the corpus has no match (minutes)' } : {}),
    notes: [
      'Builds are real corpus builds recalculated by PoB 2.68.1 for 3.30; numbers are conditional calculations, not game tests.',
      'card_dps uses the author configuration; verified.* uses the standard T' + (request.map_tier ?? 16) + ' map boss / rare encounters (as the generator).',
      'Price = lower bound of known parts; unknown parts are never 0. Budget filter drops only builds whose known parts already exceed it.'
    ],
    next: rows.length ? `design deliver --card ${rows[0].card} --out <new dir>${request.budget ? ' --budget ' + request.budget.amount + (request.budget.currency === 'divine' ? 'div' : 'c') : ''}` : 'no exact match: see alternatives (relaxed requests) or generation'
  };
}
// Verified rows first, ordered by weighted log-normalised standard-encounter metrics; unverified rows keep their order.
export function rerankVerified(rows, w) {
  const v = rows.filter(r => r.verified && !r.verified.error && finite(r.verified.boss_dps));
  if (!v.length) return rows;
  const metric = { dps: r => r.verified.boss_dps, ehp: r => r.metrics.ehp, max_hit: r => r.verified.weakest_max_hit ?? r.metrics.weakest_max_hit };
  const span = Object.fromEntries(Object.entries(metric).map(([k, f]) => { const xs = v.map(f).filter(x => finite(x) && x > 0).map(Math.log10); return [k, [Math.min(...xs), Math.max(...xs)]]; }));
  for (const r of v) {
    let s = 0, wt = 0;
    for (const k of ['dps', 'ehp', 'max_hit']) { const x = metric[k](r), [lo, hi] = span[k]; if (!finite(x) || x <= 0) continue; s += w[k] * (hi > lo ? (Math.log10(x) - lo) / (hi - lo) : 1); wt += w[k]; }
    r.verified_score = round(wt ? s / wt : 0, 4);
  }
  const rest = rows.filter(r => !v.includes(r));
  v.sort((a, b) => b.verified_score - a.verified_score);
  rows.splice(0, rows.length, ...v, ...rest);
  rows.forEach((r, i) => { r.rank = i + 1; });
  return rows;
}

export function recommendCommand(args) {
  const { options } = flags(args, ['request', 'text', 'ascendancy', 'skill', 'themes', 'avoid', 'budget', 'priority', 'max-buttons', 'min-life', 'min-ehp', 'min-weakest-max-hit', 'map-tier', 'limit', 'verify', 'min-level', 'per-skill', 'out', 'cards'], ['rebuild-index', 'full']);
  const request = requestFromOptions(options);
  const result = recommend({ request, limit: Number(options.limit ?? 8), verify: Number(options.verify ?? 0), minLevel: Number(options['min-level'] ?? 85), perSkill: Number(options['per-skill'] ?? 2),
    cards: options.cards ? path.resolve(options.cards) : cardDirectory(), rebuild: !!options['rebuild-index'], log: m => process.stderr.write(m + '\n') });
  if (options.out) atomicJson(path.resolve(options.out), result);
  if (options.full) return result;
  return { ...result, recommendations: result.recommendations.map(({ score_parts, supports, keystones, uniques, form, pool, class: _c, ...r }) => r) };
}
export const recommendHelp = {
  'design recommend [--text "free request"] [--ascendancy A,B] [--skill name] [--themes t1,t2] [--avoid t1,t2] [--budget 20div|3000c] [--priority balanced|boss_dps|ehp|weakest_max_hit|cost] [--max-buttons N] [--min-life N] [--min-ehp N] [--min-weakest-max-hit N] [--map-tier 16] [--limit 8] [--verify K] [--request req.json] [--out f.json] [--full] [--rebuild-index]':
    'Best matching real 3.30 builds from the corpus (PoB-recalculated BuildCards): request filters, percentile score by priority, one build per skill+ascendancy, dated price of known parts (lower bound) and 3.30 item legality; --verify K recalculates the top K on the standard map boss/rare encounters'
};
