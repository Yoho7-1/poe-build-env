// Item legality in 3.30 (SYSTEM-ROADMAP item 1): where every implicit and enchant line of a delivered rare can
// come from, and what the pinned data proves about it. Three outcomes per line, never guessed:
//   available               - a 3.30 source exists for this item (base implicit in range, spawnable Eldritch
//                             implicit on a flagged item, spawnable corruption implicit on a Corrupted item,
//                             essence/fossil/veiled mod on its item class, labyrinth enchant of its class);
//   unavailable_in_league   - the pinned 3.30 data proves no current source (legacy base implicit range, Synthesis
//                             implicit, Eldritch implicit with zero 3.30 spawn weight, unique-only/legacy base,
//                             labyrinth enchant of another item class);
//   unknown (precise reason) - the source exists only in data we cannot date (Heist enchant, Harvest alternate
//                             quality, Scourge, Crucible) or the line contradicts the item text (a corruption
//                             implicit without "Corrupted", a unique modifier on a rare).
// Item-level verdict: an acquisition structural failure stays "fail"; otherwise any unavailable line makes the
// item "unavailable_in_league"; any remaining reason keeps it "unknown"; only an empty reason list is "pass".
import { firstWeight } from '../experiments/craft-lab/engine.mjs';

const ELDRITCH = new Set(['searing_exarch_implicit', 'eater_of_worlds_implicit']);
// Evidence for each source class, cited in reports (no network: repo audit and pinned data only).
export const SOURCE_EVIDENCE = {
  base: 'pinned RePoE 3.30.0.4 base implicit (same as PoB 2.68.1 Data/Bases)',
  eldritch: 'Eldritch currency, core since 3.17; 3.30 spawn weight > 0 on the base tags (RePoE 3.30.0.4)',
  corruption: 'Vaal Orb / Altar of Corruption; at most two Vaal implicits (3.30 patch notes, craft-lab rules corrupt.implicit_330)',
  essence: 'Essence mod for this item class (RePoE 3.30.0.4 essences)',
  fossil: 'Fossil forced mod allowed on the base tags (RePoE 3.30.0.4 fossils)',
  labyrinth_enchant: 'Labyrinth enchantment mod with spawn weight > 0 on the base tags (RePoE 3.30.0.4 generation_type enchantment)',
  labyrinth_enchant_wrong_item_class: 'Labyrinth enchantment whose RePoE 3.30.0.4 spawn weights are > 0 only for other item classes: it cannot exist on this item',
  labyrinth_enchant_zero_weight: 'Labyrinth enchantment with spawn weight 0 for every tag in RePoE 3.30.0.4 (removed or replaced enchant): 3.30 source not dated, unknown',
  veiled: 'Unveiled mod with spawn weight > 0 on the base tags (RePoE 3.30.0.4 domain unveiled; Veiled Chaos is in 3.30, 3.30.0b hotfix, craft-lab rule veiled.chaos_330b)',
  talisman_enchant: 'Talisman enchant: availability in 3.30 not verified in the repository sources',
  magnitude: 'Values scaled by catalyst quality or "modifier magnitudes" lines as pinned PoB 2.68.1 Item.lua does (tags, ModScalability); the scaling line keeps its own source verdict',
  synthesis: 'non-unique synthesised items unobtainable since 3.29 (Harvest synthesise removed; mechanics-patch-audit #30)',
  legacy_base_implicit_range: 'value outside the 3.30 base implicit range (RePoE 3.30.0.4 and PoB 2.68.1 agree) on an item without another source',
  eldritch_not_spawnable: 'Eldritch implicit with spawn weight 0 for every tag of the base in 3.30 (e.g. Exarch "reduced Mana Cost of Attacks" replaced in 3.29, mechanics-patch-audit #29)',
  base_not_released: 'base release_state is not "released" in RePoE 3.30.0.4 (unique_only/legacy): no rare can drop on it',
  heist_enchant: 'Heist equipment enchant: availability in 3.30 not verified in the repository sources',
  harvest_alternate_quality: 'Harvest alternate quality: availability in 3.30 not verified in the repository sources',
  scourge: 'Scourge modifier: availability in 3.30 not verified in the repository sources',
  crucible: 'Crucible modifier: availability in 3.30 not verified in the repository sources',
};

// One matched implicit row (appraisal shape) -> { source, availability, reason }.
export function classifyImplicit(cat, { base, tags, flags = [], row, corruptedCount = 0 }) {
  const mod = cat.mods.get(row.id) ?? { id: row.id, generation_type: row.generation_type };
  const weight = () => firstWeight(mod.spawn_weights ?? [], tags, 0);
  const out = (source, availability, reason = null) => ({ source, availability, reason: reason && `${reason}:${row.id}` });
  if (row.from_base) return out('base', 'available');
  const gen = mod.generation_type, id = mod.id;
  if (ELDRITCH.has(gen)) {
    const flagged = flags.includes(gen === 'searing_exarch_implicit' ? 'Searing Exarch Item' : 'Eater of Worlds Item') || row.eldritch_line_flag;
    if (!(weight() > 0)) return out('eldritch', 'unavailable_in_league', 'eldritch_implicit_not_spawnable');
    return flagged ? out('eldritch', 'available') : out('eldritch', 'unknown', 'eldritch_implicit_without_item_flag');
  }
  if (gen === 'corrupted') {
    if (!flags.includes('Corrupted')) return out('corruption', 'unknown', 'corrupted_implicit_without_corrupted_flag');
    if (!(weight() > 0)) return out('corruption', 'unknown', 'corrupted_implicit_not_spawnable_on_base');
    if (corruptedCount > 2) return out('corruption', 'unknown', 'more_than_two_corrupted_implicits');
    return out('corruption', 'available');
  }
  if (/^SynthesisImplicit/.test(id)) return out('synthesis', 'unavailable_in_league', 'synthesis_implicit');
  if (/EnchantmentHeist/.test(id)) return out('heist_enchant', 'unknown', 'implicit_source_unverified_3_30:heist_enchant');
  if (/^HarvestAlternate/.test(id)) return out('harvest_alternate_quality', 'unknown', 'implicit_source_unverified_3_30:harvest_alternate_quality');
  if (/^TalismanEnchant/.test(id)) return out('talisman_enchant', 'unknown', 'implicit_source_unverified_3_30:talisman_enchant');
  if (/^scourge_/.test(gen)) return out('scourge', 'unknown', 'implicit_source_unverified_3_30:scourge');
  if (/^crucible/.test(gen)) return out('crucible', 'unknown', 'implicit_source_unverified_3_30:crucible');
  if (gen === 'enchantment') return out('labyrinth_enchant', 'unknown', 'enchant_in_implicit_block');
  if (/^Mutated/.test(id)) return out('mutated_unique', 'unknown', 'unique_modifier_on_rare');
  const otherBase = [...cat.bases.values()].some(b => b.id !== base?.id && b.implicits.includes(id));
  return otherBase ? out('other_base_implicit', 'unknown', 'implicit_of_other_base') : out('unique', 'unknown', 'unique_modifier_on_rare');
}

// Explicit mod matched outside the natural base pool: a proven 3.30 source for this item class, or null.
export function explicitSource(cat, { base, tags, modId }) {
  const mod = cat.mods.get(modId);
  if (mod?.domain === 'unveiled' && firstWeight(mod.spawn_weights ?? [], tags, 0) > 0) return 'veiled';
  for (const e of cat.essences.values()) if (Object.values(e.mods ?? {}).includes(modId) && e.mods[base.item_class] === modId) return 'essence';
  for (const f of cat.fossils.values()) if ((f.forced_mods ?? []).includes(modId) && (f.allowed_tags ?? []).some(t => tags.has(t))) return 'fossil';
  return null;
}

// Refines the acquisition structural verdict with line sources. `appraisal` is item-appraise output (or null when
// it failed), `acq` the rareAcquisition record. Returns { status, reasons, failures, unavailable, sources }.
export function itemLegality(acq, appraisal, cat) {
  const structural = acq?.structural ?? { status: 'unknown', reasons: acq?.reasons ?? ['structural_unavailable'], failures: [] };
  const failures = [...(structural.failures ?? [])], reasons = [], unavailable = [], sources = [];
  if (!appraisal) {
    const base = /Unknown base "([^"]+)"/.exec((acq?.reasons ?? []).join(' '))?.[1];
    const row = base && [...cat.allBases.values()].find(b => b.name === base);
    if (row && row.release_state !== 'released') unavailable.push(`base_not_released:${row.release_state}:${base}`);
    else reasons.push(...(acq?.reasons ?? ['appraise_failed']));
    return verdict();
  }
  const legality = appraisal.legality ?? { implicits: [], enchants: [], unmatched_implicits: [], unmatched_mods: [] };
  const tags = new Set(legality.tags ?? []);
  for (const r of structural.reasons ?? []) {
    if (failures.includes(r)) continue;
    if (r.startsWith('implicit_source_unverified:') || r === 'unmatched_implicit_lines') continue; // replaced below
    if (r.startsWith('not_in_base_pool:')) {
      const id = r.slice('not_in_base_pool:'.length), source = explicitSource(cat, { base: { item_class: appraisal.item.item_class }, tags, modId: id });
      if (source) { sources.push({ mod: id, source }); continue; }
    }
    if (r === 'unmatched_explicit_lines') { for (const row of legality.unmatched_mods) reasons.push(`unmatched_explicit:${row.class}`); continue; }
    reasons.push(r);
  }
  for (const row of legality.implicits) {
    sources.push({ mod: row.id, source: row.source, availability: row.availability });
    if (row.availability === 'unavailable_in_league') unavailable.push(row.reason);
    else if (row.availability !== 'available') reasons.push(row.reason);
  }
  for (const row of legality.unmatched_implicits) {
    if (/^Allocates /.test(row.text)) continue; // anoint operation, not an implicit
    if (row.legacy_base_implicit) unavailable.push(`legacy_base_implicit_range:${row.legacy_base_implicit}`);
    else reasons.push(`unmatched_implicit:${row.class}`);
  }
  for (const row of legality.enchants) {
    if (row.availability === 'available' || /^Allocates /.test(row.text)) { if (row.source) sources.push({ enchant: row.text, source: row.source, ...(row.unmarked ? { unmarked: true } : {}) }); continue; }
    if (row.availability === 'unavailable_in_league') unavailable.push(row.reason); else reasons.push(row.reason);
  }
  return verdict();
  function verdict() {
    const uniq = list => [...new Set(list.filter(Boolean))];
    const status = failures.length ? 'fail' : unavailable.length ? 'unavailable_in_league' : reasons.length ? 'unknown' : 'pass';
    return { schema: 'poe-item-legality/1', status, reasons: uniq([...failures, ...unavailable, ...reasons]), failures: uniq(failures), unavailable: uniq(unavailable), sources };
  }
}
