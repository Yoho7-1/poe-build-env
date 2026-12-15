// Affix layer of the generated rare kit (plan revision 6, stage 3). The kit plan fixes what every build needs (life,
// resistances, attributes, weapon damage); its open affix slots are filled by measured value: PoB calculates the kit
// with each affix type added to every item that can hold it, types are ranked by gain per item, and the filled kit is
// kept only if it beats the plain one. Repairs regenerate the kit with the same ranking (row.kit_fill).
import { itemKit, fillCandidates, eldritchValue } from './design-kit.mjs';
import { valueOf, decideLayer, layerRecord, layerGain, slotItem, withItems } from './design-layers.mjs';

// Affixes without an effect PoB could show on damage or EHP: not worth a calculation.
const INERT = /ItemFoundRarity|LightRadius|AttackerTakesDamage|FromEnemyDeath|GainPerTarget|StunRecovery|AttributeRequirements|StunDuration|StunThreshold|^BeltFlask|^BeltIncreasedFlask|^BeltReducedFlask|LeechPermyriad|^MovementVelocity$/;
const DEFENCE = /EnergyShield|Evasion|PhysicalDamageReduction|Resistance|Life|Armour/;

// Pure: probe order. Affixes on the scaling axes first, then defence, then the rest: a short budget tests the likely ones.
export function fillOrder(candidates, axes, family) {
  return candidates.filter(c => !INERT.test(c.type)).map(c => ({ ...c, prior: eldritchValue(c.text, axes ?? [], family) }))
    .sort((a, b) => (b.prior > 0) - (a.prior > 0) || DEFENCE.test(b.type) - DEFENCE.test(a.type) || b.prior - a.prior || a.type.localeCompare(b.type));
}
// Items of `next` in the slots that still hold the untouched item of `prev`: uniques, anoints and repairs stay.
export function swapKit(changes, prev, next) {
  const map = {};
  for (const item of next.replace_items) { const old = slotItem(prev, item.slot), now = slotItem(changes, item.slot); if (old && now && now.text === old.text && item.text !== old.text) map[item.slot] = item; }
  return { changes: withItems(changes, map), slots: Object.keys(map) };
}

export function probeKitFill({ ctx, file, final, finalChanges, proto, row, budget }) {
  const alternative = 'the same kit with empty affix slots', none = (reason, decided_by) => ({ final, finalChanges, layers: [layerRecord('gear', false, null, alternative, reason, { decided_by })] });
  const args = proto.kitArgs, plain = itemKit(args);
  const variants = fillOrder(fillCandidates(args), args.axes, row.family).map(c => ({ ...c, ...swapKit(finalChanges, plain, itemKit({ ...args, fill: [c.type] })) })).filter(v => v.slots.length);
  if (!variants.length) return none('no open affix slot on the kit', 'no_option');
  if (budget.left() < 2) return none('not probed (calculation budget)', 'budget');
  const confirm = 1, res = ctx.batch(file, variants.map(v => v.changes), budget.sub(budget.left() - confirm)), v0 = valueOf(final);
  const probes = variants.map(v => { const r = res.get?.(v.changes); if (!r || r.error) return null; const gain = layerGain(valueOf(r), v0); return { type: v.type, side: v.side, slots: v.slots.length, gain, per_item: Math.round(gain.total / v.slots.length * 100) / 100 }; }).filter(Boolean);
  const ranked = probes.filter(p => p.per_item > 0).sort((a, b) => b.per_item - a.per_item || a.type.localeCompare(b.type));
  const extra = { probes: ranked.slice(0, 12), probed: probes.length, not_probed: variants.length - probes.length };
  if (!ranked.length) return { final, finalChanges, layers: [layerRecord('gear', false, null, alternative, 'no affix improved the prototype', extra)] };
  const fill = ranked.map(p => p.type), filled = swapKit(finalChanges, plain, itemKit({ ...args, fill }));
  const r = ctx.batch(file, [filled.changes], budget).get?.(filled.changes);
  const d = r && !r.error ? decideLayer(valueOf(r), v0) : null;
  if (!d?.taken) return { final, finalChanges, layers: [layerRecord('gear', false, d?.gain ?? null, alternative, r?.error ? 'the filled kit failed in PoB' : 'the filled kit does not beat the plain one', extra)] };
  row.kit_fill = fill; proto.kitArgs = { ...args, fill };
  return { final: r, finalChanges: filled.changes, layers: [layerRecord('gear', true, d.gain, alternative, `open affixes of ${filled.slots.length} items filled by PoB gain: ${fill.slice(0, 6).join(', ')}`, extra)] };
}

const ELEMENTS = ['Fire', 'Cold', 'Lightning'];
// The calculation output has the capped resistance but not always its maximum: the base cap is 75%.
const short = (o, e) => Number.isFinite(o?.[e + 'Resist']) ? Math.max(0, (o[e + 'ResistMax'] ?? 75) - o[e + 'Resist']) : 0;
export const missingResists = output => ELEMENTS.filter(e => short(output, e) > 0);
// A unique takes the resistances of the rare it replaced: the remaining rares give up their least valuable affixes.
export function repairResists({ ctx, file, final, finalChanges, proto, row, budget }) {
  const missing = missingResists(final.output);
  if (!missing.length || budget.left() < 1) return { final, finalChanges, step: missing.length ? { step: 'resistances', missing, taken: false, reason: 'calculation budget' } : null };
  const args = proto.kitArgs, fill = [...new Set([...missing.map(e => e + 'Resistance'), 'AllResistances', ...(args.fill ?? [])])];
  const next = swapKit(finalChanges, itemKit(args), itemKit({ ...args, fill }));
  const r = next.slots.length ? ctx.batch(file, [next.changes], budget).get?.(next.changes) : null;
  const deficit = o => ELEMENTS.reduce((n, e) => n + short(o, e), 0);
  const ok = r && !r.error && deficit(r.output) < deficit(final.output) && !(valueOf(r).sustain < 0 && valueOf(final).sustain >= 0);
  const step = { step: 'resistances', missing, taken: !!ok, slots: next.slots, deficit_before: deficit(final.output), deficit_after: ok ? deficit(r.output) : null };
  if (!ok) return { final, finalChanges, step };
  row.kit_fill = fill; proto.kitArgs = { ...args, fill };
  return { final: r, finalChanges: next.changes, step };
}
