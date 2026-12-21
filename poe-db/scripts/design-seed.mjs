// Corpus seeding for the WP5 generator (WP5b item 3): a prototype starts from the tree, items, masteries, jewels,
// flasks and auras of the closest real corpus build instead of a tree grown from the class start and a generic kit.
// Only the main skill group is replaced by the candidate skill; everything else is the author's solution to the
// basics (mana, attributes, defences). Pure ranking here; the engine part lives in design-generate.mjs.
import path from 'node:path';
import fs from 'node:fs';
import { corpusDirectory } from './corpus.mjs';
import { readCards, qualityFilter } from './corpus-learn.mjs';
import { referenceDb, priceQuery } from './reference-store.mjs';

const DOT_FORMS = new Set(['skill_dot', 'ignite', 'poison', 'bleed']);
const stem = f => String(f ?? '').replace(/\.(xml|json)$/i, '');
// Card damage form -> generator form family (design-blueprint damageFormOf).
export function cardFamily(card) {
  const tags = new Set(card.skills?.main?.tags ?? []);
  if (card.damage?.scope === 'minion' || tags.has('minion')) return 'minion';
  if (tags.has('totem')) return 'totem';
  if (tags.has('trap') || tags.has('mine')) return 'trap_mine';
  if (tags.has('brand')) return 'brand';
  if (DOT_FORMS.has(card.damage?.primary_form) && !tags.has('attack')) return 'damage_over_time';
  return tags.has('attack') ? 'attack_hit' : 'spell_hit';
}

// Similarity cannot authorize carrying attack recovery into summon/spell actions.
export function seedArchitecture(card, wanted) {
  const source = cardFamily(card), target = wanted.form;
  const sourceSkill = card.features?.main_skill ?? null;
  const incompatible = source !== target, changed = sourceSkill !== wanted.skill;
  return { status: !sourceSkill || !target ? 'unknown' : incompatible ? 'incompatible' : 'compatible',
    source_family: source, target_family: target ?? null, main_changed: changed,
    providers_require_revalidation: changed || incompatible,
    request_fit_require_revalidation: changed || incompatible,
    reasons: incompatible ? ['main_action_family_changed'] : changed ? ['main_skill_changed'] : [] };
}

// Similarity of a corpus build to a candidate skill: the same skill dominates; then the same form family (attack vs
// spell vs DoT vs minion decides tree, items and sustain), shared gem tags and the main damage type.
export function seedScore(card, { skill, form, damageTypes = [], tags = [] }) {
  const reasons = [];
  let s = 0;
  if (card.features?.main_skill === skill) { s += 100; reasons.push('same_skill'); }
  const fam = cardFamily(card);
  if (fam === form) { s += 20; reasons.push(`form:${form}`); }
  else if ((fam === 'attack_hit') !== (form === 'attack_hit') || (fam === 'minion') !== (form === 'minion')) s -= 30;
  const shared = (card.skills?.main?.tags ?? []).filter(t => tags.includes(t) && !['grants_active_skill', 'intelligence', 'strength', 'dexterity', 'active_skill'].includes(t));
  s += 3 * shared.length; if (shared.length) reasons.push(`tags:${shared.join(',')}`);
  if (damageTypes.length && card.features?.primary_type && damageTypes.includes(card.features.primary_type)) { s += 10; reasons.push(`type:${card.features.primary_type}`); }
  return { score: s, reasons };
}

// Lower bound of a seed's unique-item cost in divine (cheapest stored variant per unique, poe.ninja divineValue of
// one snapshot: no chaos/divine conversion). Rares have no price: the bound is a floor, never a full budget.
export function uniqueCostFloor(uniques = [], lookup) {
  let div = 0; const unknown = [], priced = [];
  for (const u of uniques) {
    const v = lookup(u);
    if (v == null) { unknown.push(u); continue; }
    div += v; priced.push({ name: u, divine: Math.round(v * 10) / 10 });
  }
  return { divine_floor: Math.round(div * 10) / 10, priced, unknown };
}
let priceDb = null;
export function defaultUniqueLookup(platform = 'pc') {
  return name => {
    try {
      priceDb ??= referenceDb(undefined, { readOnly: true });
      const r = priceQuery('get', name, priceDb, { platform, limit: 20 }).results.map(x => x.variant?.divineValue).filter(v => typeof v === 'number' && v >= 0);
      return r.length ? Math.min(...r) : null;
    } catch { return null; }
  };
}

// Best seeds for one candidate row: quality-filtered cards of the same ascendancy whose main group is a normal
// (not item-granted) group, sorted by similarity, then level. With budgetDivine, seeds whose unique-cost floor
// already exceeds the budget come after every seed within it (their strength would come from gear the request cannot buy).
export function seedsFor(row, gem, { cards = null, minLevel = 80, top = 1, directory = corpusDirectory(), budgetDivine = null, lookup = null } = {}) {
  const list = cards ?? readCards();
  const q = qualityFilter(list, { minLevel,allowSimilar:true });
  const want = { skill: gem.name, form: row.form, damageTypes: row.damage_types ?? [], tags: gem.tags ?? [] };
  const priceOf = budgetDivine != null ? (lookup ?? defaultUniqueLookup()) : null;
  return list.filter(c => q.keep.has(stem(c.identity?.file ?? c._card)) && c.features?.ascendancy === row.ascendancy)
    .map(c => {
      const s = seedScore(c, want);
      s.architecture = seedArchitecture(c, want);
      if (!priceOf) return { card: c, ...s };
      const cost = uniqueCostFloor(c.features?.uniques ?? [], priceOf);
      const over = cost.divine_floor > budgetDivine;
      return { card: c, ...s, over, reasons: over ? [...s.reasons, `over_budget:${cost.divine_floor}div>${budgetDivine}`] : s.reasons, cost };
    })
    .filter(x => x.score > 0 && x.architecture.status === 'compatible')
    .sort((a, b) => (a.over ? 1 : 0) - (b.over ? 1 : 0) || b.score - a.score || (b.card.identity?.level ?? 0) - (a.card.identity?.level ?? 0) || stem(a.card.identity?.file).localeCompare(stem(b.card.identity?.file)))
    .slice(0, top)
    .map(x => ({ xml: path.join(directory, 'xml', `${stem(x.card.identity.file)}.xml`), file: stem(x.card.identity.file), main_skill: x.card.features?.main_skill ?? null,
      main_group: x.card.skills?.main_selection?.chosen_group ?? null, level: x.card.identity?.level ?? null, source: x.card.identity?.source ?? null, score: x.score, reasons: x.reasons, architecture: x.architecture, unique_cost_floor: x.cost ?? null }))
    .filter(s => fs.existsSync(s.xml));
}

// An open request authorizes an eligible native action, not just a similar surrogate.
// Use the already filtered pool so themes, exclusions and gem eligibility still apply.
export function nativeSeedRow(row, seed, pool, request) {
  if (request.skill != null) return row;
  return pool.find(r => r.ascendancy === row.ascendancy && r.skill === seed.main_skill
    && r.form === row.form && !(r.avoided?.length) && !(r.themes_missing?.length)) ?? row;
}

// Imported guides sometimes append a level-one, zero-quality Support to a full link.
// Only remove that explicit overflow; never invent a replacement or cut an active gem.
export function authorLinkWithinLimit(gems, links, supportNames) {
  const kept = [...gems], dropped = [];
  for (let i = kept.length - 1; i >= 0 && kept.length > links; i--) {
    const g = kept[i];
    if (supportNames.has(g.name) && g.level === 1 && g.quality === 0) {
      dropped.unshift(...kept.splice(i, 1));
    }
  }
  return { gems: kept, dropped };
}

// Seed configuration (WP11 stage 1): the author's Configuration tab describes the author's skill and play (charges,
// "been hit recently", enemy conditions, Pantheon) and is not part of the architecture. A seeded prototype replaces the
// main skill, so it runs on the configuration of a new PoB build (defaults of PoB's ConfigTab:NewConfigSet, read from
// the class base run) like scratch prototypes do. Pure: author/defaults = runPob `config` tables; scenario keys stay
// with the scenario. Keys without a default (nil in PoB) reset to false/0: PoB applies a check only when true and a
// count only when non-zero. Custom modifier blocks are not inputs and are reported, not reset.
export function neutralConfig(author = {}, defaults = {}, scenarioKeys = [], known = null, { sameAction = false } = {}) {
  const skip = new Set(scenarioKeys), config = {}, kept = [], ignored = [], fields = [];
  for (const [k, v] of Object.entries(author)) {
    if (skip.has(k) || k === 'customMods' || JSON.stringify(defaults[k]) === JSON.stringify(v)) continue;
    // A key from another PoB version that this engine does not define has no effect here and cannot be written.
    if (known && !known.has(k)) { ignored.push(k); continue; }
    if (sameAction && ['pantheonMajorGod', 'pantheonMinorGod', 'meleeDistance'].includes(k)) { config[k]=v; kept.push(k); fields.push({field:k,policy:'preserve',value:v,provenance:'seed.config',reason:'same action defensive choice or distance; uptime not inferred'}); continue; }
    fields.push({field:k,policy:'normalize',provenance:'seed.config',reason:'author combat condition is not uptime evidence'});
    // CalcOffence MAX shows only Ruthless blows and divides DPS rate by count.
    // An absent ConfigTab default means AVERAGE, not preservation of author MAX.
    if (k === 'ruthlessSupportMode') config[k] = 'AVERAGE';
    else if (k in defaults) config[k] = defaults[k];
    else if (typeof v === 'boolean') config[k] = false;
    else if (typeof v === 'number') config[k] = 0;
    else kept.push(k);
  }
  return { config, reset: Object.keys(config).filter(k => !kept.includes(k)).sort(), kept, ignored, fields };
}

// Weapon class of an author's weapon from its base-type line (coarse: Sword/Axe/Mace/Staff/...). null when unknown.
const WEAPON_WORDS = [[/\b(Sword|Rapier)\b/, 'Sword'], [/\b(Axe)\b/, 'Axe'], [/\b(Mace|Maul|Hammer|Club|Sledgehammer)\b/, 'Mace'], [/\bSceptre\b/, 'Sceptre'],
  [/\b(Staff|Stave)\b/, 'Staff'], [/\bBow\b/, 'Bow'], [/\bClaw\b/, 'Claw'], [/\bDagger\b/, 'Dagger'], [/\bWand\b/, 'Wand']];
export function weaponClassOf(itemText = '') {
  const lines = String(itemText).split('\n').map(s => s.trim()).filter(Boolean);
  const rarity = /^Rarity:\s*(\w+)/i.exec(lines[0] ?? '')?.[1]?.toUpperCase();
  const base = rarity === 'NORMAL' || rarity === 'MAGIC' ? lines.slice(1, 3).join(' ') : (lines[2] ?? '');
  return WEAPON_WORDS.find(([re]) => re.test(base))?.[1] ?? null;
}
// A seed keeps the author's weapon; a skill that restricts weapons (gem weapon_restrictions: "One Hand Sword", ...)
// cannot be used with a weapon of another class (PoB: "No usable weapon equipped"). Unknown class is compatible.
export function weaponCompatible(itemText, restrictions = []) {
  const cls = weaponClassOf(itemText);
  if (!restrictions.length || !cls) return { ok: true, weapon: cls };
  return { ok: restrictions.some(r => r.includes(cls)), weapon: cls };
}
// Text of the item in a PoB XML slot ("Weapon 1"), or null.
export function slotItemText(xml, slot = 'Weapon 1') {
  const id = new RegExp(`<Slot [^>]*itemId="(\\d+)"[^>]*name="${slot}"`).exec(xml)?.[1];
  if (!id || id === '0') return null;
  return new RegExp(`<Item id="${id}">([\\s\\S]*?)</Item>`).exec(xml)?.[1] ?? null;
}

// PoB group labels and set titles are printable ASCII, 1-100 characters (pob-edit.lua asciiTitle; an empty label fails
// there too). An author's label (Cyrillic, "→" from a migrated set name) is mapped to ASCII; when nothing printable is
// left the label is undefined and not sent.
export function asciiLabel(label) {
  const s = String(label ?? '').replace(/[→⇒]/g, '->').replace(/[–—]/g, '-').replace(/[^\x20-\x7E]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100).trim();
  return s || undefined;
}

// A seed keeps the author's tree, which can hold more points than the request level gives (passive_available). Trim it
// by removing leaf nodes (at most one allocated tree neighbour; the class start counts) of the lowest kind first: small
// passives, notables, masteries, jewel sockets, keystones. Ascendancy nodes and keep are never removed; the last notable
// of a group with an allocated mastery stays. Pure; returns the removed nodes in removal order (may be short of excess).
const TRIM_RANK = { normal: 0, notable: 1, mastery: 2, jewel_socket: 3, keystone: 4 };
// Removing an author's recovery source while adapting level is not a neutral
// point trim. Keep explicit mana recovery/cost nodes; an insufficient removable
// pool remains a short trim, to be rejected by the existing point-budget gate.
export const preservesManaPlan = n => (n.stats ?? []).some(s =>
  /Leeched as Mana|Mana gained (?:for each|on)|Regenerate .*Mana|increased Mana Regeneration|reduced Mana Cost|less Mana Cost/i.test(s));
export function trimTreeLeaves(t, allocated, excess, { start = null, keep = new Set() } = {}) {
  const live = new Set([...allocated].map(Number)), removed = [];
  const at = id => t.nodes.get(id);
  const lastMasteryNotable = n => [...live].some(id => at(id)?.type === 'mastery' && at(id).group === n.group)
    && ![...live].some(id => id !== n.id && at(id)?.type === 'notable' && at(id).group === n.group);
  while (removed.length < excess) {
    let best = null;
    for (const id of live) {
      const n = at(id);
      if (!n || n.ascendancy || keep.has(id) || preservesManaPlan(n) || !(n.type in TRIM_RANK)) continue;
      if (n.type !== 'mastery') {
        const deg = [...n.links].filter(o => o === start || (live.has(o) && at(o) && !at(o).ascendancy && at(o).type !== 'mastery')).length;
        if (deg > 1 || (n.type === 'notable' && lastMasteryNotable(n))) continue;
      }
      if (!best || TRIM_RANK[n.type] < TRIM_RANK[best.type] || (TRIM_RANK[n.type] === TRIM_RANK[best.type] && id < best.id)) best = n;
    }
    if (!best) break;
    live.delete(best.id); removed.push({ id: best.id, name: best.name, type: best.type });
  }
  return removed;
}

// Indices of non-main groups that reserve (an active gem with HasReservation, or a support adding it, e.g. Blasphemy),
// last first: the order in which a seed whose unreserved mana does not cover the main skill's cost drops them.
export function reservingGroups(groups, gems) {
  const byName = new Map([...gems.values()].map(x => [`${x.is_support ? 's' : 'a'}:${x.name}`, x]));
  const reserves = gr => (gr.gems ?? []).some(y => byName.get('a:' + y.name)?.types?.includes('HasReservation') || (byName.get('s:' + y.name)?.support_gem?.added_types ?? []).includes('HasReservation'));
  return groups.map((gr, i) => (!gr.main && reserves(gr) ? i : -1)).filter(i => i >= 0).reverse();
}
