// Plan revision 5, phase 3: uniques the corpus builds of the skill wear (design-hints), probed by PoB against the
// generated kit slot they replace. A unique is taken only when it beats the kit item (decideLayer: DPS% + EHP%, mana
// and attribute guards) and fits the request budget; the taken set is confirmed by one combined run. Prices come from
// the dated poe.ninja snapshot (lowest line of the name, a floor); a unique with no price line is probed only without
// a budget. Weapons: a two-handed unique empties the off-hand slot.
import { QUALITY_SLOTS } from './design-kit.mjs';
import { generateUniqueCandidates, uniquesCatalog } from './analysis-candidates.mjs';
import { uniqueFloorLookup, budgetChaos } from './delivery-pricing.mjs';
import { decideLayer, layerRecord, layerGain, valueOf, withItems, slotItem, carriesCurseSlot } from './design-layers.mjs';

export const UNIQUE_SLOTS = ['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Belt', 'Amulet', 'Ring 1', 'Ring 2', 'Weapon 1', 'Weapon 2'];
export const HINT_UNIQUE_SHARE = 0.15, HINT_UNIQUES_MAX = 8, UNIQUE_BUDGET_SHARE = 0.5;
const TWO_HANDED = /Two Hand|Staff|Bow|Warstaff/i;

// Candidate list from hints: slot -> top names (share >= HINT_UNIQUE_SHARE), the ring slot pair shares one list.
export function hintUniqueTargets(hints, { maxPerSlot = 2 } = {}) {
  const out = [];
  for (const [slot, list] of Object.entries(hints?.uniques ?? {})) {
    if (!UNIQUE_SLOTS.includes(slot)) continue;
    for (const u of list.filter(u => u.share >= HINT_UNIQUE_SHARE).slice(0, maxPerSlot)) if (!out.some(o => o.name === u.name)) out.push({ slot, name: u.name, share: u.share });
  }
  return out.sort((a, b) => b.share - a.share).slice(0, HINT_UNIQUES_MAX);
}

export function affordable(floor, budgetChaosValue) {
  if (budgetChaosValue == null) return { ok: true, reason: null };
  if (floor == null) return { ok: false, reason: 'no price line in the snapshot while a budget is set' };
  return floor <= budgetChaosValue * UNIQUE_BUDGET_SHARE ? { ok: true, reason: null } : { ok: false, reason: `floor ${Math.round(floor)}c > ${UNIQUE_BUDGET_SHARE * 100}% of the budget` };
}

// Lines of a taken unique that PoB does not model are the game's own text: reported like an author's item lines
// (not modelled, effect unknown), not a defect of the generated kit. Lines in other slots stay ours.
export const uniqueUnparsed = (run, slots) => (run?.unparsed_item_modifiers ?? []).filter(u => slots.includes(u.slot)).map(u => ({ slot: u.slot, line: u.line }));
// A unique is worn at 20% quality like the rares; text without a quality line gets one before its implicit count.
export const withQuality = text => /^Quality: /m.test(text) ? text.replace(/^Quality: \+?(\d+)%?/m, (m, q) => Number(q) < 20 ? 'Quality: 20' : m) : text.replace(/^(Implicits: \d+)/m, 'Quality: 20\n$1');
export function probeHintUniques({ ctx, file, final, finalChanges, row, request, budget }) {
  const targets = hintUniqueTargets(row.hints);
  if (!targets.length) return { final, finalChanges, layers: [layerRecord('uniques', false, null, 'generated rare kit', 'no unique used by corpus builds of the skill', { decided_by: 'no_option' })] };
  const cap = budgetChaos(request).chaos ?? null;
  const prices = (() => { try { return uniqueFloorLookup(); } catch { return null; } })();
  const catalog = uniquesCatalog();
  const variants = [], skipped = [];
  try {
    for (const t of targets) {
      const slot = t.slot === 'Ring 2' ? 'Ring 1' : t.slot;
      if (!slotItem(finalChanges, slot)) { skipped.push({ ...t, reason: 'slot not in the kit' }); continue; }
      if (carriesCurseSlot(slotItem(finalChanges, slot).text)) { skipped.push({ ...t, reason: 'the amulet anoint carries the second curse' }); continue; }
      let cands = [];
      try { cands = generateUniqueCandidates({ file, slot, search: t.name }).candidates.filter(c => c.generated?.name === t.name).slice(0, 2); } catch (e) { skipped.push({ ...t, reason: String(e.message).slice(0, 120) }); continue; }
      if (!cands.length) { skipped.push({ ...t, reason: 'no 3.30 obtainable variant with PoB text' }); continue; }
      const floor = prices?.floor(t.name) ?? null, fit = affordable(floor, cap);
      if (!fit.ok) { skipped.push({ ...t, floor, reason: fit.reason }); continue; }
      const twoHanded = slot === 'Weapon 1' && catalog.some(r => r.name === t.name && TWO_HANDED.test(r.item_class ?? ''));
      for (const c of cands) {
        const raw = c.changes.replace_items[0], item = { ...raw, slot, text: QUALITY_SLOTS.has(slot) ? withQuality(raw.text) : raw.text };
        variants.push({ ...t, slot, floor, label: c.label, item, twoHanded, changes: withItems(finalChanges, { [slot]: item, ...(twoHanded && slotItem(finalChanges, 'Weapon 2') ? { 'Weapon 2': null } : {}) }) });
      }
    }
  } finally { prices?.close(); }
  if (!variants.length) return { final, finalChanges, layers: [layerRecord('uniques', false, null, 'generated rare kit', 'hinted uniques not probed: ' + skipped.map(s => `${s.name} (${s.reason})`).join('; '), { decided_by: 'no_option', skipped })] };
  const res = ctx.batch(file, variants.map(v => v.changes), budget);
  const v0 = valueOf(final);
  const probes = variants.map(v => { const r = res.get?.(v.changes); return r && !r.error ? { ...v, r, ...decideLayer(valueOf(r), v0) } : { ...v, r: null, taken: false, gain: null, guard: r?.error ? 'PoB error' : 'not probed (calculation budget)' }; });
  // Best positive unique per slot, then all of them together; the combined set replaces the kit only if it beats it.
  const best = new Map();
  for (const p of probes.filter(p => p.r && p.taken && p.gain.total > 0).sort((a, b) => b.gain.total - a.gain.total)) if (!best.has(p.slot)) best.set(p.slot, p);
  let changes = finalChanges, r = final;
  const chosen = [...best.values()];
  if (chosen.length === 1) { changes = chosen[0].changes; r = chosen[0].r; }
  else if (chosen.length > 1 && budget.left() > 0) {
    let c = finalChanges;
    for (const p of chosen) c = withItems(c, { [p.slot]: p.item, ...(p.twoHanded && slotItem(c, 'Weapon 2') ? { 'Weapon 2': null } : {}) });
    const rc = ctx.batch(file, [c], budget).get?.(c);
    if (rc && !rc.error && decideLayer(valueOf(rc), v0).taken && layerGain(valueOf(rc), v0).total >= chosen[0].gain.total) { changes = c; r = rc; }
    else { changes = chosen[0].changes; r = chosen[0].r; chosen.splice(1); }
  }
  const taken = changes !== finalChanges;
  return { final: r, finalChanges: changes, unparsed: taken ? uniqueUnparsed(r, chosen.map(p => p.slot)) : [], layers: [layerRecord('uniques', taken, taken ? layerGain(valueOf(r), v0) : null, 'generated rare kit item in the same slot',
    taken ? `taken: ${chosen.map(p => `${p.name} in ${p.slot} (${p.gain.total >= 0 ? '+' : ''}${p.gain.total}%, floor ${p.floor == null ? 'unknown' : Math.round(p.floor) + 'c'})`).join(', ')}` : 'no hinted unique beat the kit item',
    { probes: probes.map(p => ({ name: p.name, slot: p.slot, share: p.share, floor: p.floor, taken: chosen.includes(p), gain: p.gain, guard: p.guard })), skipped })] };
}
