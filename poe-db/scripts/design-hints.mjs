// Corpus hints for building from scratch (plan revision 5, phase 2). A corpus build is never delivered: it only tells
// the generator what builds of this skill tend to use. For a requested main skill the hint set is the weighted
// frequency of main-link supports, keystones, ascendancy notables, tree notables, uniques per slot and ascendancies
// among corpus builds of the same skill (weight 1); when those are few, the closest builds by gem tags fill in with a
// weight equal to their similarity. Every hint is a candidate or an order, never a choice: PoB decides.
import fs from 'node:fs';
import path from 'node:path';
import { cardDirectory } from './build-card.mjs';
import { corpusDirectory } from './corpus.mjs';
import { flags } from './workspace.mjs';
import { normalizeAscendancy } from './design-blueprint.mjs';
import { loadYardstick, skillYardstick } from './corpus-yardstick.mjs';
import { cardQuality } from './corpus-quality.mjs';
import { gemUniqueTarget } from './analysis-candidates.mjs';

export const HINTS_SCHEMA = 'poe-design-hints/1';
const round = (v, d = 2) => (Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null);
const lc = s => String(s ?? '').toLowerCase();
// Awakened/Vaal names collapse to the base gem: the generator probes base supports and the main skill itself.
export const baseGemName = name => String(name ?? '').replace(/^(Awakened|Vaal) /, '');

let cardCache = null;
export function loadHintCards({ cards = cardDirectory(), minLevel = 85 } = {}) {
  if (cardCache?.dir === cards && cardCache.minLevel === minLevel) return cardCache.rows;
  const rows = [];
  for (const f of fs.existsSync(cards) ? fs.readdirSync(cards).filter(f => f.endsWith('.json')).sort() : []) {
    let c; try { c = JSON.parse(fs.readFileSync(path.join(cards, f), 'utf8')); } catch { continue; }
    if (c.kind !== 'build_card' || (c.identity?.level ?? 0) < minLevel || !c.skills?.main?.name) continue;
    rows.push({ id: c.signature ?? f.slice(0, 16), pob: c.identity?.pob_sha256 ?? null, file: c.identity?.file ?? null, ascendancy: (a => normalizeAscendancy(a) ?? a)(c.identity?.ascendancy ?? c.features?.ascendancy ?? null),
      class: c.identity?.class ?? null, skill: c.skills.main.name, minion: !!c.skills.main.minion, tags: c.skills.main.tags ?? [],
      utility: [...new Set((c.skills.active ?? []).filter(a => !a.item_granted && a.name !== c.skills.main.name).map(a => a.name))],
      supports: (c.skills.main.supports ?? []).map(baseGemName), keystones: c.tree?.keystones ?? [], ascendancy_notables: c.tree?.ascendancy_notables ?? [],
      uniques: (c.items?.equipped ?? []).filter(e => e.rarity === 'UNIQUE').map(e => ({ slot: e.slot, name: String(e.name).split(',')[0].trim() })),
      dps: c.damage?.effective_dps ?? null, ehp: c.defense?.ehp ?? null, pool: c.defense?.pool ?? null,
      facts: { identity: { origin: { origin_patch: c.identity?.origin?.origin_patch ?? null } }, defense: { resists: c.defense?.resists }, foundation: { attributes: c.foundation?.attributes, mana: c.foundation?.mana },
        resources: { mana_sustain_per_second: c.resources?.mana_sustain_per_second }, items: { equipped: (c.items?.equipped ?? []).filter(e => /Flask/.test(e.slot)) } } });
  }
  cardCache = { dir: cards, minLevel, rows };
  return rows;
}

// Tag similarity of two skills (Jaccard over gem tags without bookkeeping tags).
const IGNORED_TAGS = new Set(['grants_active_skill', 'strength', 'dexterity', 'intelligence']);
export function tagSimilarity(a, b) {
  const x = new Set(a.map(lc).filter(t => !IGNORED_TAGS.has(t))), y = new Set(b.map(lc).filter(t => !IGNORED_TAGS.has(t)));
  if (!x.size || !y.size) return 0;
  let inter = 0; for (const t of x) if (y.has(t)) inter++;
  return inter / (x.size + y.size - inter);
}

// Every build gets its quality (corpus-quality.mjs): it scales the weight of a hint and decides who is a strength reference.
export const withQuality = (rows, table = {}) => rows.map(r => r.facts && !r.quality ? { ...r, quality: cardQuality(r.facts, table[r.pob] ?? null) } : r);
const qualityWeight = r => r.quality?.weight ?? 1;

// Weighted matches: same skill (weight 1) first; below `enough` builds, the nearest builds by tags (weight = similarity,
// at least minSimilarity) fill up to `enough`. An ascendancy narrows the set only when `minAscendancy` builds of this
// very skill remain: three merely similar builds are not evidence about the skill.
export function matchCards(rows, { skill, tags = [], ascendancy = null, enough = 12, minSimilarity = 0.34, minAscendancy = 3 }) {
  const same = rows.filter(r => lc(baseGemName(r.skill)) === lc(baseGemName(skill)));
  let out = same.map(r => ({ ...r, weight: qualityWeight(r), basis: 'same_skill' }));
  if (out.length < enough && tags.length) {
    const near = rows.filter(r => !same.includes(r)).map(r => ({ ...r, weight: round(tagSimilarity(tags, r.tags), 3), basis: 'similar_tags' }))
      .filter(r => r.weight >= minSimilarity).map(r => ({ ...r, weight: round(r.weight * qualityWeight(r), 3) })).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
    out = [...out, ...near.slice(0, enough - out.length)];
  }
  if (ascendancy) { const own = out.filter(r => r.ascendancy === ascendancy && r.basis === 'same_skill'); if (own.length >= minAscendancy) return { rows: own, scope: 'ascendancy' }; }
  return { rows: out, scope: 'skill' };
}

// Strength reference of a skill: its own builds, its gem family, and every build at least as similar as the one that fills the set to 20
// (dropping a random fifth of the corpus moves the median less than with 12). Ties are all taken: cutting them by card id made the reference jump with the corpus. Broken builds are left out.
export function referenceRows(rows, { skill, tags = [], enough = 20, minSimilarity = 0.34, baseOf = gemBase }) {
  const name = lc(baseGemName(skill)), base = lc(baseOf(baseGemName(skill)) ?? name), out = [], near = [];
  for (const r of rows.filter(r => r.quality?.reference !== false)) {
    const n = baseGemName(r.skill);
    if (lc(n) === name) out.push({ ...r, basis: 'same_skill' }); else if (lc(baseOf(n) ?? n) === base) out.push({ ...r, basis: 'same_family' });
    else { const weight = tagSimilarity(tags, r.tags); if (weight >= minSimilarity) near.push({ ...r, weight, basis: 'similar_tags' }); }
  }
  near.sort((a, b) => b.weight - a.weight);
  const missing = enough - out.length, cut = missing > 0 ? near[Math.min(missing, near.length) - 1]?.weight ?? Infinity : Infinity;
  return [...out, ...near.filter(r => r.weight >= cut)];
}
const baseCache = new Map();
function gemBase(name) { if (!baseCache.has(name)) { let b = null; try { b = gemUniqueTarget(name); } catch { b = null; } baseCache.set(name, b); } return baseCache.get(name); }

// share = weighted share of all matched builds, own = how many builds of the skill itself have it.
function tally(rows, pick) {
  const m = new Map(), own = new Map(), total = rows.reduce((s, r) => s + r.weight, 0) || 1;
  for (const r of rows) for (const k of new Set(pick(r))) { m.set(k, (m.get(k) ?? 0) + r.weight); if (r.basis === 'same_skill') own.set(k, (own.get(k) ?? 0) + 1); }
  return [...m].map(([name, w]) => ({ name, share: round(w / total, 3), own: own.get(name) ?? 0 })).sort((a, b) => b.share - a.share || a.name.localeCompare(b.name));
}

// Tree notables of matched builds, from the corpus XML (allocated node ids -> notable/keystone names).
export function treeNotables(rows, t, { xmlDir = path.join(corpusDirectory(), 'xml') } = {}) {
  const names = new Map();
  for (const r of rows) {
    const file = r.file && path.join(xmlDir, r.file);
    if (!file || !fs.existsSync(file)) continue;
    const spec = /<Spec\b[^>]*\bnodes="([^"]*)"/.exec(fs.readFileSync(file, 'utf8'));
    if (!spec) continue;
    names.set(r.id, spec[1].split(',').map(Number).map(id => t.nodes.get(id)).filter(n => n && n.type === 'notable' && !n.ascendancy).map(n => n.name));
  }
  return names;
}

// Ascendancy notables come from builds of that ascendancy (any skill, nearest by tags): builds of other ascendancies
// cannot say which of its notables to take.
export function ascendancyRows(rows, { skill, tags, ascendancy, enough = 12, minSimilarity = 0.34 }) {
  return rows.filter(r => r.ascendancy === ascendancy).map(r => { const same = lc(baseGemName(r.skill)) === lc(baseGemName(skill)); return { ...r, weight: same ? 1 : round(tagSimilarity(tags, r.tags), 3), basis: same ? 'same_skill' : 'similar_tags' }; })
    .filter(r => r.weight >= minSimilarity).map(r => ({ ...r, weight: round(r.weight * qualityWeight(r), 3) })).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id)).slice(0, enough);
}

export function designHints({ skill, tags = [], ascendancy = null, t = null, rows = loadHintCards(), top = 12, yardstick = loadYardstick() } = {}) {
  if (!skill) throw Error('design hints needs the main skill');
  rows = withQuality(rows, yardstick?.rows);
  const m = matchCards(rows, { skill, tags, ascendancy });
  const r = m.rows, same = r.filter(x => x.basis === 'same_skill').length;
  const tree = t ? treeNotables(r, t) : null;
  const uniquesBySlot = {};
  for (const u of tally(r, x => x.uniques.map(u => `${u.slot}\u0000${u.name}`))) {
    const [slot, name] = u.name.split('\u0000');
    (uniquesBySlot[slot] ??= []).push({ name, share: u.share, own: u.own });
  }
  for (const k of Object.keys(uniquesBySlot)) uniquesBySlot[k] = uniquesBySlot[k].slice(0, 4);
  return { schema: HINTS_SCHEMA, skill, ascendancy, scope: m.scope, builds: r.length, same_skill: same, similar: r.length - same,
    note: 'share = weighted share of matched builds (the skill itself weighs 1, similar skills by tag similarity, both scaled by build quality and patch); own = builds of the skill itself. Hints for candidates and probe order; PoB decides every choice.',
    ascendancies: tally(r, x => [x.ascendancy].filter(Boolean)).slice(0, 6),
    supports: tally(r, x => x.supports).slice(0, top), keystones: tally(r, x => x.keystones).slice(0, 8),
    ascendancy_notables: tally(ascendancy ? ascendancyRows(rows, { skill, tags, ascendancy }) : r, x => x.ascendancy_notables).slice(0, 8),
    tree_notables: tree ? tally(r.filter(x => tree.has(x.id)), x => tree.get(x.id)).slice(0, 24) : null,
    utility: tally(r, x => x.utility ?? []).slice(0, 40),
    uniques: uniquesBySlot, defence_pool: tally(r, x => [x.pool].filter(Boolean)).slice(0, 3),
    // Strength reference over every ascendancy: the skill's own builds, else the nearest by tags (weak_reference).
    yardstick: yardstick ? { ...skillYardstick(referenceRows(rows, { skill, tags }), yardstick.rows),
      left_out: rows.filter(r => r.quality?.reference === false && lc(baseGemName(r.skill)) === lc(baseGemName(skill))).length } : null };
}

export function hintsCommand(args) {
  const { options } = flags(args, ['skill', 'ascendancy', 'top'], []);
  if (!options.skill) throw Error('design hints --skill "<active skill gem>" [--ascendancy A]');
  return import('./design-generate.mjs').then(async g => {
    const { loadTree } = await import('./tree-graph.mjs');
    const gem = [...g.loadGems().values()].find(x => lc(x.name) === lc(options.skill) && !x.is_support);
    if (!gem) throw Error('Unknown active skill gem: ' + options.skill);
    return designHints({ skill: gem.name, tags: gem.tags ?? [], ascendancy: options.ascendancy ?? null, t: loadTree(), top: Number(options.top ?? 12) });
  });
}
export const hintsHelp = {
  'design hints --skill "<active skill gem>" [--ascendancy A] [--top 12]':
    'Corpus hints for building from scratch: weighted frequencies of supports, keystones, ascendancy and tree notables, uniques per slot and ascendancies among corpus builds of the skill (nearest by gem tags when few); hints only, PoB decides'
};
