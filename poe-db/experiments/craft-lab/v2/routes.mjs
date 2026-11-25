// Route builders for Craft Lab v2 (S3): Harvest tagged reforge, Harvest augment finish, optional Harvest
// resistance swap finish (caller-stated cost only), fossil pairs, and a bench finish with the multimod.
// A route is a craftsim policy (ordered {when, action} rules) plus an optional target override; it never
// adds a game rule. Which route is tried and how candidates are ranked is an engine heuristic
// (rule route.policy_heuristic); the game rules a route exercises are the rule ids of its actions.
// Every route is evaluated only by simulation; nothing here is a probability, a price or a quote.
import { baseOf } from './catalog.mjs';
import { createSession } from './session.mjs';
import { pool, tierInfo } from './draw.mjs';
import { itemTags } from './item.mjs';
import { fossilWeight, harvestCost } from './actions/crafts.mjs';
import { rules, ruleValue } from './rules.mjs';

const SCHEMA = 'craft-lab-v2-routes/1';
const ALCH = { when: { rarity: 'normal' }, action: 'Orb of Alchemy' };
const CHAOS = { action: 'Chaos Orb' };
const ELEMENT_RES = { fire: 'FireResistance', cold: 'ColdResistance', lightning: 'LightningResistance' };
const MULTIMOD = /ItemGenerationCanHaveMultipleCraftedMods$/;

const confidence = ids => {
  const out = {};
  for (const id of ids) { const c = rules[id]?.conf ?? 'unregistered'; out[c] = (out[c] ?? 0) + 1; }
  return out;
};
const route = (id, family, policy, ruleIds, extra = {}) => {
  const ids = [...new Set(['route.policy_heuristic', ...ruleIds])];
  return { id, family, policy, rule_ids: ids, confidence: confidence(ids), approximations: ids.filter(r => !['data', 'official'].includes(rules[r]?.conf)), assumptions: [], ...extra };
};
const omit = (family, reason, extra = {}) => ({ family, status: 'omitted', reason, ...extra });

// Target entries {min_tier:[{type,tier}]} from the scenario; anything else is kept but not used for ranking.
function targetTypes(scenario) {
  const out = [];
  for (const entry of scenario?.target?.all ?? []) for (const t of entry.min_tier ?? []) if (t.type) out.push({ type: t.type, tier: t.tier, entry });
  return out;
}

// Rare clone of the scenario item and the base pool of each target type (tier <= wanted), from data.
function context(catalog, scenario) {
  const { seed: _seed, ...start } = scenario;
  const session = createSession(catalog, { ...start, seed: 1, target: null, budget: null });
  const item = structuredClone(session.item); item.rarity = 'rare'; item.mods = item.mods.filter(r => r.fractured);
  const tags = itemTags(catalog, item), types = targetTypes(scenario);
  const qualifies = (mod, t) => mod.type === t.type && (tierInfo(catalog, item, mod, tags, 100).tier ?? Infinity) <= t.tier;
  const rows = pool(catalog, item, { respect_tags: false }).rows.map(r => ({ ...r, mod: catalog.mods.get(r.id) }));
  const byType = types.map(t => ({ ...t, mods: rows.filter(r => qualifies(r.mod, t)).map(r => r.mod) }));
  for (const t of byType) {
    const tagSets = t.mods.map(m => new Set(m.implicit_tags));
    t.tags = tagSets.length ? [...tagSets[0]].filter(tag => tagSets.every(s => s.has(tag))) : [];
    t.side = t.mods[0]?.generation_type ?? null;
  }
  return { item, tags, types: byType, base: baseOf(catalog, item.base_id), rows, qualifies, influenced: (scenario.item.influences ?? []).length > 0 };
}
const others = (types, t) => types.filter(o => o !== t).map(o => o.entry);
// The missing type is absent at any tier: a low-tier mod of its family would make the addition ineligible.
const absent = t => ({ not: { min_tier: [{ type: t.type, tier: 30 }] } });
const sumCost = cost => Object.values(cost).reduce((a, b) => a + b, 0);

// Harvest tagged reforge: Alchemy from normal, then the reforge of one tag until the target holds.
function harvestReforge(ctx, limit) {
  const table = ruleValue('harvest.tagged_cost'), byTag = new Map();
  for (const t of ctx.types) for (const tag of t.tags) if (Object.hasOwn(table, tag)) byTag.set(tag, (byTag.get(tag) ?? 0) + 1);
  const missing = ctx.types.filter(t => !t.tags.some(tag => Object.hasOwn(table, tag))).map(t => t.type);
  const ranked = [...byTag].sort((a, b) => b[1] - a[1] || sumCost(table[a[0]]) - sumCost(table[b[0]]) || (a[0] < b[0] ? -1 : 1)).slice(0, limit);
  const routes = ranked.map(([tag, covers]) => route('harvest_reforge:' + tag, 'harvest_reforge', [ALCH, { action: { type: 'harvest', method: 'reforge', tag } }],
    ['orb.alchemy', 'harvest.tagged_reforge', 'harvest.tagged_cost', 'harvest.meta_first_mod', 'harvest.no_strands'], { tag, covers_target_types: covers }));
  const omitted = missing.length ? [omit('harvest_reforge', 'no_harvest_reforge_tag_for_type', { types: missing })] : [];
  if (!routes.length) omitted.push(omit('harvest_reforge', 'no_target_type_carries_a_harvest_reforge_tag'));
  return { routes, omitted };
}

// Harvest augment as a finisher: Chaos until every other target holds, then "add a <tag> mod and remove
// another random mod" while the missing type's side has room; a removed target mod sends the item back to Chaos.
function harvestAugment(ctx, limit) {
  if (ctx.influenced) return { routes: [], omitted: [omit('harvest_augment', 'refused_on_influenced_item', { rule: 'harvest.augment' })] };
  if (ctx.types.length < 2) return { routes: [], omitted: [omit('harvest_augment', 'needs_two_or_more_target_types')] };
  const table = ruleValue('harvest.augment'), routes = [], missing = [];
  for (const t of ctx.types) {
    const tag = t.tags.filter(x => Object.hasOwn(table, x)).sort((a, b) => sumCost(table[a]) - sumCost(table[b]) || (a < b ? -1 : 1))[0];
    if (!tag || !t.side) { missing.push(t.type); continue; }
    const when = { all: [...others(ctx.types, t), absent(t), { [t.side === 'prefix' ? 'open_prefixes' : 'open_suffixes']: { min: 1 } }] };
    routes.push(route(`harvest_augment:${tag}:${t.type}`, 'harvest_augment', [ALCH, { when, action: { type: 'harvest', method: 'augment', tag } }, CHAOS],
      ['orb.alchemy', 'orb.chaos', 'harvest.augment'], { tag, finishes: t.type }));
  }
  const omitted = missing.length ? [omit('harvest_augment', 'no_harvest_augment_tag_for_type', { types: missing })] : [];
  return { routes: routes.slice(0, limit), omitted };
}

// Harvest resistance swap as a finisher. 3.30 published no per-type Lifeforce split, so the route exists only
// with a caller-stated cost (assume.harvest_swap_cost); otherwise it is omitted.
function harvestSwap(ctx, assume) {
  const res = ctx.types.filter(t => Object.values(ELEMENT_RES).includes(t.type));
  if (!res.length) return { routes: [], omitted: [] };
  if (!assume?.harvest_swap_cost) return { routes: [], omitted: [omit('harvest_swap', 'swap_cost_unpublished_3_30_requires_assume', { rule: 'harvest.swap_cost_330' })] };
  try { harvestCost(null, { method: 'swap', kind: 'resistance', cost: assume.harvest_swap_cost }); }
  catch (e) { return { routes: [], omitted: [omit('harvest_swap', 'invalid_assumed_swap_cost', { error: e.message })] }; }
  const routes = [], wanted = new Set(ctx.types.map(t => t.type));
  for (const t of res) {
    const to = Object.keys(ELEMENT_RES).find(k => ELEMENT_RES[k] === t.type);
    for (const from of Object.keys(ELEMENT_RES).filter(k => k !== to && !wanted.has(ELEMENT_RES[k]))) {
      const when = { all: [...others(ctx.types, t), absent(t), { min_tier: [{ type: ELEMENT_RES[from], tier: t.tier }] }] };
      routes.push(route(`harvest_swap:${from}->${to}`, 'harvest_swap', [ALCH, { when, action: { type: 'harvest', method: 'swap', kind: 'resistance', from, to, cost: structuredClone(assume.harvest_swap_cost) } }, CHAOS],
        ['orb.alchemy', 'orb.chaos', 'harvest.swap', 'harvest.swap_cost_330', 'route.swap_cost_assumed'], { finishes: t.type, assumptions: [{ id: 'harvest_swap_cost', value: structuredClone(assume.harvest_swap_cost) }] }));
    }
  }
  return { routes, omitted: routes.length ? [] : [omit('harvest_swap', 'every_other_element_is_also_a_target')] };
}

// Fossils usable on this base that change at least one tag weight; a fossil that zeroes a tag carried by a
// target mod is excluded (a zero blocks whatever another fossil boosts: rule fossil.stacking).
function fossilCandidates(catalog, ctx) {
  const blocked = [], ok = [];
  for (const fz of catalog.fossils.values()) {
    if (!fz.name || fz.forced_mods?.length || fz.mirrors || fz.added_mods?.length) continue;
    if (!fz.positive_mod_weights.length && !fz.negative_mod_weights.length) continue;
    if (fz.allowed_tags.length && !fz.allowed_tags.some(t => ctx.tags.has(t))) continue;
    if (fz.forbidden_tags.some(t => ctx.tags.has(t))) continue;
    if (catalog.allBases.get(fz.id)?.release_state !== 'released') continue;
    const zero = new Set(fz.negative_mod_weights.filter(w => w.weight === 0).map(w => w.tag));
    const hit = ctx.types.filter(t => t.mods.length && t.mods.every(m => m.implicit_tags.some(tag => zero.has(tag))));
    if (hit.length) { blocked.push({ fossil: fz.name, blocks: hit.map(t => t.type) }); continue; }
    ok.push(fz);
  }
  return { ok, blocked };
}
// Ranking score: per target type, its weight share of the whole fossil-weighted pool, summed. A heuristic
// for which pairs to simulate, not a success chance.
function share(ctx, source) {
  const w = r => fossilWeight(source, r.mod);
  const total = ctx.rows.reduce((a, r) => a + r.weight * w(r), 0);
  if (!(total > 0)) return 0;
  return ctx.types.reduce((a, t) => a + ctx.rows.filter(r => ctx.qualifies(r.mod, t)).reduce((s, r) => s + r.weight * w(r), 0) / total, 0);
}
function fossilPairs(catalog, ctx, limit) {
  const { ok, blocked } = fossilCandidates(catalog, ctx), omitted = blocked.length ? [omit('fossil_pair', 'fossil_blocks_a_target_type', { fossils: blocked })] : [];
  if (ok.length < 2) return { routes: [], omitted: [...omitted, omit('fossil_pair', 'fewer_than_two_compatible_fossils')] };
  const base = share(ctx, []), single = new Map(ok.map(f => [f.name, share(ctx, [f])])), pairs = [];
  for (let i = 0; i < ok.length; i++) for (let j = i + 1; j < ok.length; j++) {
    const s = share(ctx, [ok[i], ok[j]]);
    if (s > Math.max(single.get(ok[i].name), single.get(ok[j].name)) && s > base) pairs.push({ names: [ok[i].name, ok[j].name].sort(), s });
  }
  pairs.sort((a, b) => b.s - a.s || (a.names.join() < b.names.join() ? -1 : 1));
  if (!pairs.length) return { routes: [], omitted: [...omitted, omit('fossil_pair', 'no_pair_improves_target_share_over_its_singles')] };
  const routes = pairs.slice(0, limit).map(p => route('fossil_pair:' + p.names.join('+'), 'fossil_pair', [ALCH, { action: { type: 'fossils', fossils: p.names } }],
    ['orb.alchemy', 'fossil.stacking', 'fossil.resonator', 'fossil.corroded_bypass', 'meta.blocks_essence_fossil', 'harvest.no_strands', 'route.fossil_pair_rank'],
    { fossils: p.names, resonator: 'Potent Chaotic Resonator', rank_score: Math.round(p.s * 1e6) / 1e6, rank_score_unfossiled: Math.round(base * 1e6) / 1e6 }));
  return { routes, omitted };
}

// Bench finish: once every natural target holds and the sides have room, craft the listed mods (and the multimod
// first when there are two or more). The target becomes naturals + crafted mods, so open slots are checked by the
// simulation instead of being assumed. The multimod is itself a crafted suffix.
export function benchFinish(catalog, scenario, benchMods = []) {
  const ctx = context(catalog, scenario), cls = ctx.base.item_class;
  const recipeFor = id => [...catalog.recipes.values()].find(r => r.actions?.add_explicit_mod === id && r.item_classes.includes(cls));
  const crafts = benchMods.map(id => ({ id, mod: catalog.mods.get(id), recipe: recipeFor(id) }));
  const bad = crafts.filter(c => !c.mod || !c.recipe);
  if (!crafts.length) return { status: 'omitted', reason: 'no_bench_crafts' };
  if (bad.length) return { status: 'omitted', reason: 'no_bench_recipe_for_class', mods: bad.map(c => c.id) };
  const groups = crafts.flatMap(c => c.mod.groups);
  if (new Set(groups).size !== groups.length) return { status: 'omitted', reason: 'bench_crafts_share_a_family' };
  let multimod = null;
  if (crafts.length > 1) {
    if (crafts.length > 2) return { status: 'omitted', reason: 'more_than_two_crafts_exceed_multimod_limit', rule: 'meta.multimod' };
    const recipe = [...catalog.recipes.values()].find(r => MULTIMOD.test(r.actions?.add_explicit_mod ?? '') && r.item_classes.includes(cls));
    if (!recipe) return { status: 'omitted', reason: 'no_multimod_recipe_for_class' };
    multimod = { id: recipe.actions.add_explicit_mod, mod: catalog.mods.get(recipe.actions.add_explicit_mod), recipe };
  }
  const all = multimod ? [multimod, ...crafts] : crafts;
  const need = { prefix: 0, suffix: 0 }; for (const c of all) need[c.mod.generation_type]++;
  const naturals = scenario.target?.all ?? [];
  const room = [...(need.prefix ? [{ open_prefixes: { min: need.prefix } }] : []), ...(need.suffix ? [{ open_suffixes: { min: need.suffix } }] : [])];
  const rulesOut = [];
  // First craft needs the whole room and no crafted mod yet; later crafts need the previous crafts in place.
  rulesOut.push({ when: { all: [...naturals, ...room, { crafted: false }] }, action: { type: 'bench', recipe: all[0].recipe.id } });
  for (let i = 1; i < all.length; i++) rulesOut.push({ when: { all: [...naturals, { mods: all.slice(0, i).map(c => c.id) }, { not: { mods: [all[i].id] } }] }, action: { type: 'bench', recipe: all[i].recipe.id } });
  const ids = ['bench.fixed_mod', 'bench.one_crafted', 'bench.metamod_slot', ...(multimod ? ['meta.multimod', 'meta.recipes_330', 'meta.blocks_essence_fossil'] : [])];
  return { status: 'ok', target: { all: [...naturals, { mods: crafts.map(c => c.id) }] }, rules: rulesOut, rule_ids: ids, need,
    crafts: all.map(c => ({ mod: c.id, recipe: c.recipe.id, side: c.mod.generation_type, multimod: c === multimod })) };
}
// Prepends a bench finish to a route's reroll rules (after the normal->Alchemy rule).
export function withBenchFinish(base, finish) {
  if (finish?.status !== 'ok') return null;
  const [first, ...rest] = base.policy, lead = first?.when?.rarity === 'normal' ? [first] : [];
  const policy = [...lead, ...finish.rules, ...(lead.length ? rest : base.policy)];
  const ids = [...new Set([...base.rule_ids, ...finish.rule_ids])];
  return { ...base, id: base.id + '+bench' + (finish.crafts.some(c => c.multimod) ? '_multimod' : ''), policy, target: finish.target, bench: finish.crafts, rule_ids: ids, confidence: confidence(ids),
    approximations: ids.filter(r => !['data', 'official'].includes(rules[r]?.conf)) };
}

// Mechanics asked for that 3.30 does not have (per the pinned registry and the 3.30 notes).
const ABSENT = [
  omit('harvest_remove_add', 'not_in_3_30_harvest_list', { rule: 'harvest.remove_add_absent', note: 'Remove-X / remove-non-X-add-X crafts are not in the Harvest list the registry holds; 3.30 notes add none' }),
  omit('harvest_keep_side_reforge', 'not_in_3_30_harvest_list', { rule: 'harvest.remove_add_absent' }),
];

// craftRoutes(catalog, scenario, {bench, limits, assume}) -> {schema, routes, omitted}
// bench: mod ids of crafted mods the finished item carries; assume: {harvest_swap_cost:{name:n}} (optional).
export function craftRoutes(catalog, scenario, { bench = [], harvest_tags = 2, augments = 2, fossil_pairs = 2, assume = null } = {}) {
  const ctx = context(catalog, scenario);
  if (!ctx.types.length) return { schema: SCHEMA, routes: [], omitted: [omit('all', 'no_tiered_natural_target')] };
  if (ctx.base.domain !== 'item') return { schema: SCHEMA, routes: [], omitted: [omit('harvest', 'requires_equipment_base'), omit('fossil_pair', 'not_ranked_for_non_equipment')] };
  const parts = [harvestReforge(ctx, harvest_tags), harvestAugment(ctx, augments), harvestSwap(ctx, assume), fossilPairs(catalog, ctx, fossil_pairs)];
  const routes = parts.flatMap(p => p.routes), omitted = [...parts.flatMap(p => p.omitted), ...ABSENT];
  if (bench.length < 2) omitted.push(omit('multimod', 'needs_two_bench_crafts', { rule: 'meta.multimod' }));
  if (bench.length) {
    const finish = benchFinish(catalog, scenario, bench);
    if (finish.status === 'ok') routes.push(withBenchFinish(route('alch_chaos', 'bench_finish', [ALCH, CHAOS], ['orb.alchemy', 'orb.chaos']), finish));
    else omitted.push(omit('bench_finish', finish.reason, finish.mods ? { mods: finish.mods } : {}));
  }
  return { schema: SCHEMA, item_class: ctx.base.item_class, target_types: ctx.types.map(t => ({ type: t.type, tier: t.tier, side: t.side, tags: t.tags, pool_mods: t.mods.length })), routes, omitted,
    note: 'Routes are policies for simulation; rank scores order candidates and are not success chances. Results of simulating them are estimated or unknown, never quotes.' };
}
