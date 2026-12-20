// Quality of corpus builds. Community pastes hold drafts, half-levelled characters and showcase snapshots, so a build is
// judged by what the generator's own prototypes must satisfy: attributes, elemental resistances, mana. Damage is never a
// criterion: dropping weak builds and then taking the median of the rest would raise the yardstick by construction.
// broken  - the character does not work as saved: not a strength reference, a weak hint;
// minor   - a small gap any player closes with one craft: still a reference, a slightly weaker hint;
// sound   - nothing found; unknown values are listed in `unknown` and never count as a flaw.
import { flags } from './workspace.mjs';
import { cardDirectory } from './build-card.mjs';

export const QUALITY_LIMITS = { resist: 75, resist_gap: 30, attribute_gap: 20, mana_gap_share: 0.5, min_ehp: 10000, comparable_dps_share: 0.05 };
export const QUALITY_WEIGHT = { sound: 1, minor: 0.8, broken: 0.3 };
// Builds of older patches were migrated: the tree is legal, but their balance and item choices are dated.
export const PATCH_WEIGHT = { '3.30': 1, '3.29': 0.8, '3.28': 0.6 };
const num = Number.isFinite;

// Pure. measured = yardstick row of the build ({boss_dps, ehp, author_dps}), null when it was not calculated.
export function cardQuality(card, measured = null) {
  const L = QUALITY_LIMITS, broken = [], minor = [], unknown = [], put = (code, gap, limit) => { if (gap > 0) (gap > limit ? broken : minor).push(`${code}:${Math.round(gap)}`); };
  const res = ['Fire', 'Cold', 'Lightning'].map(e => card.defense?.resists?.[e]);
  if (res.every(num)) put('resist', res.reduce((s, r) => s + Math.max(0, L.resist - r), 0), L.resist_gap); else unknown.push('resist');
  const a = card.foundation?.attributes;
  if (a?.requirements_known) put('attributes', (a.unmet ?? []).reduce((s, k) => s + Math.max(0, -(a[k]?.slack ?? 0)), 0), L.attribute_gap); else unknown.push('attributes');
  // Mana: only where it pays for the main skill, and neither Eldritch Battery nor a mana flask covers the gap.
  const m = card.foundation?.mana, sustain = card.resources?.mana_sustain_per_second;
  const covered = (m?.sources ?? []).includes('eldritch_battery') || (card.items?.equipped ?? []).some(e => /Flask/.test(e.slot) && /\bMana Flask|Hybrid Flask/i.test(`${e.base} ${e.name}`));
  if (!m) unknown.push('mana'); else if (m.applies && !covered && num(sustain) && sustain < 0 && m.cost_per_s > 0) put('mana', -sustain / m.cost_per_s * 100, L.mana_gap_share * 100);
  if (num(measured?.ehp)) { if (measured.ehp < L.min_ehp) broken.push(`ehp:${Math.round(measured.ehp)}`); } else unknown.push('ehp');
  // Informational: most of the damage lives in conditions the neutral configuration resets. On that configuration such
  // builds are as strong as the others (17.12 audit: median 293k against 290k), so they stay references.
  const comparable = measured && num(measured.boss_dps) && num(measured.author_dps) && measured.author_dps > 0 ? measured.boss_dps >= measured.author_dps * L.comparable_dps_share : null;
  const grade = broken.length ? 'broken' : minor.length ? 'minor' : 'sound', patch = card.identity?.origin?.origin_patch ?? null;
  return { grade, broken, minor, unknown, comparable, patch, reference: grade !== 'broken',
    weight: Math.round(QUALITY_WEIGHT[grade] * (PATCH_WEIGHT[patch] ?? PATCH_WEIGHT['3.28']) * 1000) / 1000 };
}

const count = (list, f) => { const h = {}; for (const x of list) for (const k of [f(x)].flat()) h[k] = (h[k] ?? 0) + 1; return Object.fromEntries(Object.entries(h).sort((a, b) => b[1] - a[1])); };
export async function corpusQuality({ cards = cardDirectory(), skill = null } = {}) {
  const { loadHintCards } = await import('./design-hints.mjs'), { loadYardstick } = await import('./corpus-yardstick.mjs');
  const table = loadYardstick()?.rows ?? {}, rows = loadHintCards({ cards }).filter(r => !skill || r.skill.toLowerCase() === skill.toLowerCase());
  const list = rows.map(r => ({ ...r, quality: cardQuality(r.facts, table[r.pob] ?? null) })), code = s => s.split(':')[0];
  return { builds: list.length, limits: QUALITY_LIMITS, grades: count(list, x => x.quality.grade), references: list.filter(x => x.quality.reference).length,
    not_comparable_damage: list.filter(x => x.quality.comparable === false).length, not_measured: list.filter(x => !table[x.pob]).length,
    broken_by: count(list.filter(x => x.quality.broken.length), x => x.quality.broken.map(code)), minor_by: count(list.filter(x => x.quality.minor.length), x => x.quality.minor.map(code)),
    patches: count(list, x => x.quality.patch ?? 'unknown'), references_by_patch: count(list.filter(x => x.quality.reference), x => x.quality.patch ?? 'unknown'),
    ...(skill ? { rows: list.map(x => ({ file: x.file, ascendancy: x.ascendancy, ...x.quality, boss_dps: table[x.pob]?.boss_dps ?? null, ehp: table[x.pob]?.ehp ?? null })) } : {}),
    note: 'Builds are graded, never deleted: broken builds are left out of the strength reference and weigh less in hints' };
}
export function qualityCommand(args) { const { options } = flags(args, ['skill'], []); return corpusQuality({ skill: options.skill ?? null }); }
export const qualityHelp = { 'corpus quality [--skill "<active skill gem>"]': 'Grade corpus builds by the checks the generator applies to itself (attributes, resistances, mana, minimum EHP; damage is not a criterion): sound / minor / broken, builds usable as strength reference, by patch; --skill lists the builds of a skill' };
