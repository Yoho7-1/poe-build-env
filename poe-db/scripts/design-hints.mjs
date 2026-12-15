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
    rows.push({ id: c.signature ?? f.slice(0, 16), file: c.identity?.file ?? null, ascendancy: (a => normalizeAscendancy(a) ?? a)(c.identity?.ascendancy ?? c.features?.ascendancy ?? null),
      class: c.identity?.class ?? null, skill: c.skills.main.name, minion: !!c.skills.main.minion, tags: c.skills.main.tags ?? [],
      supports: (c.skills.main.supports ?? []).map(baseGemName), keystones: c.tree?.keystones ?? [], ascendancy_notables: c.tree?.ascendancy_notables ?? [],
      uniques: (c.items?.equipped ?? []).filter(e => e.rarity === 'UNIQUE').map(e => ({ slot: e.slot, name: String(e.name).split(',')[0].trim() })),
      dps: c.damage?.effective_dps ?? null, ehp: c.defense?.ehp ?? null, pool: c.defense?.pool ?? null });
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

// Weighted matches: same skill (weight 1) first; below `enough` builds, the nearest builds by tags (weight = similarity,
// at least minSimilarity) fill up to `enough`. An ascendancy narrows the set only when it keeps `minAscendancy` builds.
export function matchCards(rows, { skill, tags = [], ascendancy = null, enough = 12, minSimilarity = 0.34, minAscendancy = 3 }) {
  const same = rows.filter(r => lc(baseGemName(r.skill)) === lc(baseGemName(skill)));
  let out = same.map(r => ({ ...r, weight: 1, basis: 'same_skill' }));
  if (out.length < enough && tags.length) {
    const near = rows.filter(r => !same.includes(r)).map(r => ({ ...r, weight: round(tagSimilarity(tags, r.tags), 3), basis: 'similar_tags' }))
      .filter(r => r.weight >= minSimilarity).sort((a, b) => b.weight - a.weight || a.id.localeCompare(b.id));
    out = [...out, ...near.slice(0, enough - out.length)];
  }
  if (ascendancy) { const asc = out.filter(r => r.ascendancy === ascendancy); if (asc.length >= minAscendancy) return { rows: asc, scope: 'ascendancy' }; }
  return { rows: out, scope: 'skill' };
}

function tally(rows, pick) {
  const m = new Map(), total = rows.reduce((s, r) => s + r.weight, 0) || 1;
  for (const r of rows) for (const k of new Set(pick(r))) m.set(k, (m.get(k) ?? 0) + r.weight);
  return [...m].map(([name, w]) => ({ name, share: round(w / total, 3) })).sort((a, b) => b.share - a.share || a.name.localeCompare(b.name));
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

const median = v => { const s = v.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

export function designHints({ skill, tags = [], ascendancy = null, t = null, rows = loadHintCards(), top = 12 } = {}) {
  if (!skill) throw Error('design hints needs the main skill');
  const m = matchCards(rows, { skill, tags, ascendancy });
  const r = m.rows, same = r.filter(x => x.basis === 'same_skill').length;
  const tree = t ? treeNotables(r, t) : null;
  const uniquesBySlot = {};
  for (const u of tally(r, x => x.uniques.map(u => `${u.slot}\u0000${u.name}`))) {
    const [slot, name] = u.name.split('\u0000');
    (uniquesBySlot[slot] ??= []).push({ name, share: u.share });
  }
  for (const k of Object.keys(uniquesBySlot)) uniquesBySlot[k] = uniquesBySlot[k].slice(0, 4);
  return { schema: HINTS_SCHEMA, skill, ascendancy, scope: m.scope, builds: r.length, same_skill: same, similar: r.length - same,
    note: 'Frequencies in corpus builds (hints for candidates and probe order); PoB decides every choice.',
    ascendancies: tally(r, x => [x.ascendancy].filter(Boolean)).slice(0, 6),
    supports: tally(r, x => x.supports).slice(0, top), keystones: tally(r, x => x.keystones).slice(0, 8),
    ascendancy_notables: tally(r, x => x.ascendancy_notables).slice(0, 8),
    tree_notables: tree ? tally(r.filter(x => tree.has(x.id)), x => tree.get(x.id)).slice(0, 24) : null,
    uniques: uniquesBySlot, defence_pool: tally(r, x => [x.pool].filter(Boolean)).slice(0, 3),
    yardstick: { median_dps: median(r.filter(x => x.basis === 'same_skill').map(x => x.dps)), median_ehp: median(r.filter(x => x.basis === 'same_skill').map(x => x.ehp)) } };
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
