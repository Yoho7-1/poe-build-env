// Item legality in 3.30 (SYSTEM-ROADMAP item 1): where every implicit and enchant line of a delivered rare can
// come from, and what the pinned data proves about it. Three outcomes per line, never guessed:
//   available               - a 3.30 source exists for this item (base implicit in range, spawnable Eldritch
//                             implicit on a flagged item, spawnable corruption implicit on a Corrupted item,
//                             essence/fossil/veiled mod on its item class, labyrinth enchant of its class);
//   unavailable_in_league   - the pinned 3.30 data proves no current source (legacy base implicit range, Synthesis
//                             implicit, Eldritch implicit with zero 3.30 spawn weight, unique-only/legacy base,
//                             labyrinth enchant of another item class);
//   unknown (precise reason) - the source exists only in data we cannot date (zero-weight lab enchants; Heist,
//                             Harvest, Talisman, Scourge, Crucible are dated by SOURCE_VERDICTS_3_30) or the line contradicts the item text (a corruption
//                             implicit without "Corrupted", a unique modifier on a rare).
// Item-level verdict: an acquisition structural failure stays "fail"; otherwise any unavailable line makes the
// item "unavailable_in_league"; any remaining reason keeps it "unknown"; only an empty reason list is "pass".
import fs from 'node:fs';
import path from 'node:path';
import { firstWeight } from '../experiments/craft-lab/engine.mjs';
import { dbRoot } from './workspace.mjs';

// 3.30 availability of enchant/implicit sources that RePoE cannot date, from official patch notes and PoE Wiki
// (fetched 2026-12-09 through source-cache.mjs, cache/research; quotes are at most 15 words). A verdict is data:
// "available" with the item classes the source reaches, ids the notes removed, or "unavailable_in_league".
const WIKI = title => `https://www.poewiki.net/index.php?title=${encodeURIComponent(title)}&action=raw`;
const FETCHED = '2026-12-09';
export const WEAPON_CLASSES = new Set(['Bow', 'Claw', 'Dagger', 'Rune Dagger', 'One Hand Axe', 'One Hand Mace', 'One Hand Sword', 'Thrusting One Hand Sword', 'Sceptre',
  'Staff', 'Warstaff', 'Two Hand Axe', 'Two Hand Mace', 'Two Hand Sword', 'Wand']);
export const SOURCE_VERDICTS_3_30 = {
  heist_enchant: { verdict: 'available', classes: { Armour: ['Body Armour'], Weapon: [...WEAPON_CLASSES] },
    removed: /WhiteSocket|Only(Red|Green|Blue)Sockets/, removed_reason: 'heist_enchant_removed_3_29',
    provenance: [
      { url: WIKI('Tailoring Orb'), fetched: FETCHED, quote: 'obtained from Curio Displays in the final reward rooms of any Grand Heist' },
      { url: WIKI('Tempering Orb'), fetched: FETCHED, quote: 'Adds or replaces an enchantment on a weapon' },
      { url: WIKI('Version 3.29.0'), fetched: FETCHED, quote: 'White Sockets ... no longer appear on Heist Rewards or from Tailoring and Tempering Orbs' },
      { url: 'data/changes-3.30.json (Version 3.30.0)', fetched: FETCHED, quote: 'Completing level 68+ Heist Contracts now has a chance to award a bonus Blueprint reveal' }] },
  harvest_alternate_quality: { verdict: 'available', classes: { Armour: ['Body Armour'], Weapon: [...WEAPON_CLASSES] },
    provenance: [
      { url: WIKI('Harvest crafting'), fetched: FETCHED, quote: 'Add an enchantment to body armour or weapons that changes its quality bonus' },
      { url: WIKI('Version 3.30.0') + ' (and 3.25.0-3.29.0, Harvest crafting version history)', fetched: FETCHED, quote: 'no removal of the quality-enchant craft in 3.25-3.30 notes' }] },
  talisman_enchant: { verdict: 'available', on: 'talisman_base_enchant',
    provenance: [
      { url: WIKI('Version 3.29.0'), fetched: FETCHED, quote: 'Talismans now have special Enchantment Modifiers, rather than special Implicit Modifiers' },
      { url: WIKI('Version 3.29.0'), fetched: FETCHED, quote: 'Talismans have a chance to drop from Red Beasts or Bestiary Bosses' },
      { url: 'vendor/pob/src/Data/Bases/amulet.lua', fetched: FETCHED, quote: 'enchantIds per Talisman base (pinned PoB 2.68.1)' }] },
  scourge: { verdict: 'unavailable_in_league', reason: 'scourge_not_core',
    provenance: [{ url: WIKI('Scourge'), fetched: FETCHED, quote: 'The Scourge mechanic has not been added to the core game' }] },
  crucible: { verdict: 'unavailable_in_league', reason: 'crucible_not_core',
    provenance: [{ url: 'https://www.pathofexile.com/forum/view-thread/3408442', fetched: FETCHED, quote: 'Crucible will not be going core' },
      { url: WIKI('Version 3.30.0') + ' (and 3.22.0-3.29.0)', fetched: FETCHED, quote: 'no later note returns Crucible trees to the core game' }] },
};

// Talisman base name -> its enchant mod ids (pinned PoB Data/Bases enchantIds); null without the vendored PoB.
let talismanEnchants = null;
export function baseEnchantIds() {
  if (talismanEnchants) return talismanEnchants;
  talismanEnchants = new Map();
  try {
    const text = fs.readFileSync(path.join(dbRoot, 'vendor/pob/src/Data/Bases/amulet.lua'), 'utf8');
    for (const m of text.matchAll(/itemBases\["([^"]+)"\] = \{([\s\S]*?)\n\}/g)) {
      const ids = /enchantIds = \{([^}]*)\}/.exec(m[2]);
      if (ids) talismanEnchants.set(m[1], [...ids[1].matchAll(/"([^"]+)"/g)].map(x => x[1]));
    }
  } catch { /* no vendored PoB: Talisman enchants stay unknown */ }
  return talismanEnchants;
}

// Verdict for a source in SOURCE_VERDICTS_3_30 on one item: { availability, reason }.
export function specialSourceVerdict(source, { modId, itemClass = null, baseName = null }) {
  const v = SOURCE_VERDICTS_3_30[source];
  if (!v) return { availability: 'unknown', reason: `enchant_source_unverified_3_30:${source}:${modId}` };
  if (v.verdict === 'unavailable_in_league') return { availability: 'unavailable_in_league', reason: `${v.reason}:${modId}` };
  if (v.removed?.test(modId)) return { availability: 'unavailable_in_league', reason: `${v.removed_reason}:${modId}` };
  if (v.classes) {
    const kind = /^Armour|HarvestAlternateArmour/.test(modId) ? 'Armour' : /^Weapon|HarvestAlternateWeapon/.test(modId) ? 'Weapon' : null;
    if (!kind || !itemClass) return { availability: 'unknown', reason: `enchant_item_class_unknown:${source}:${modId}` };
    return v.classes[kind].includes(itemClass) ? { availability: 'available', reason: null } : { availability: 'unavailable_in_league', reason: `${source}_wrong_item_class:${modId}` };
  }
  if (v.on === 'talisman_base_enchant') {
    const map = baseEnchantIds();
    if (!map.size || !baseName) return { availability: 'unknown', reason: `enchant_source_unverified_3_30:${source}:${modId}` };
    return (map.get(baseName) ?? []).includes(modId) ? { availability: 'available', reason: null } : { availability: 'unavailable_in_league', reason: `talisman_enchant_wrong_base:${modId}` };
  }
  return { availability: 'unknown', reason: `enchant_source_unverified_3_30:${source}:${modId}` };
}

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
  talisman_enchant: 'Talisman enchant (3.29 Talisman revamp): available only as the enchant of its own Talisman base (PoB Bases enchantIds); SOURCE_VERDICTS_3_30',
  magnitude: 'Values scaled by catalyst quality or "modifier magnitudes" lines as pinned PoB 2.68.1 Item.lua does (tags, ModScalability); the scaling line keeps its own source verdict',
  synthesis: 'non-unique synthesised items unobtainable since 3.29 (Harvest synthesise removed; mechanics-patch-audit #30)',
  legacy_base_implicit_range: 'value outside the 3.30 base implicit range (RePoE 3.30.0.4 and PoB 2.68.1 agree) on an item without another source',
  eldritch_not_spawnable: 'Eldritch implicit with spawn weight 0 for every tag of the base in 3.30 (e.g. Exarch "reduced Mana Cost of Attacks" replaced in 3.29, mechanics-patch-audit #29)',
  legacy_explicit_range: 'explicit line whose text only one 3.30 affix group renders (any domain, uniques included in the check) and whose value no tier of that group rolls; one group gives one mod per item, so no sum explains it (unscaled items only)',
  base_implicit_replaced: 'base implicit absent and a unique or other-base line in its place on a rare that is not Corrupted, Eldritch or Synthesised: no 3.30 operation replaces it (stale base implicit, e.g. Apothecary\'s Gloves in data/changes-3.30.json)',
  base_not_released:'base release_state is not "released" in RePoE 3.30.0.4 (unique_only/legacy): no rare can drop on it',
  heist_enchant: 'Heist enchant via Tailoring (body armour) / Tempering (weapon) Orbs from Grand Heist curio displays; socket-colour/white-socket enchants removed in 3.29; SOURCE_VERDICTS_3_30',
  harvest_alternate_quality: 'Harvest craft adding a quality-type enchant to body armour or weapons; no removal in 3.25-3.30 notes; SOURCE_VERDICTS_3_30',
  scourge: 'Scourge modifier: mechanic not added to the core game after Scourge league (PoE Wiki); SOURCE_VERDICTS_3_30',
  crucible: 'Crucible tree: "Crucible will not be going core" (official thread 3408442); SOURCE_VERDICTS_3_30',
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
  const special = source => { const v = specialSourceVerdict(source, { modId: id, itemClass: base?.item_class, baseName: base?.name }); return { source, availability: v.availability, reason: v.reason }; };
  if (/EnchantmentHeist/.test(id)) return special('heist_enchant');
  if (/^HarvestAlternate/.test(id)) return special('harvest_alternate_quality');
  if (/^TalismanEnchant/.test(id)) return special('talisman_enchant');
  if (/^scourge_/.test(gen)) return special('scourge');
  if (/^crucible/.test(gen)) return special('crucible');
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
    if (r === 'unmatched_explicit_lines') {
      for (const row of legality.unmatched_mods) {
        if (row.legacy_explicit_range) unavailable.push(`legacy_explicit_range:${row.legacy_explicit_range}`);
        else reasons.push(`unmatched_explicit:${row.class}`);
      }
      continue;
    }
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
