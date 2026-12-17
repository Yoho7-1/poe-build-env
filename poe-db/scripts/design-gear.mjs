// Affix layer of the generated rare kit (plan revision 6, stage 3). The kit plan fixes what every build needs (life,
// resistances, attributes, weapon damage); its open affix slots are filled by measured value: PoB calculates the kit
// with each affix type added to every item that can hold it, types are ranked by gain per item, and the filled kit is
// kept only if it beats the plain one. Repairs regenerate the kit with the same ranking (row.kit_fill).
import { itemKit, fillCandidates, eldritchValue } from './design-kit.mjs';
import { withAnoint } from './analysis-candidates.mjs';
import { valueOf, decideLayer, layerRecord, layerGain, layerBreaksMana, layerBreaksCost, unmetAttrs, slotItem, withItems } from './design-layers.mjs';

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

// The kit as later layers may have left it: armour without its eldritch implicits, an amulet with an anoint. The new
// item keeps the same treatment.
const ANOINT = /^(?:\{[^}]*\})*Allocates (.+)$/m;
export function swapLayeredKit(changes, args, nextArgs) {
  const first = swapKit(changes, itemKit(args), itemKit(nextArgs)), bare = swapKit(first.changes, itemKit({ ...args, axes: null }), itemKit({ ...nextArgs, axes: null }));
  const amulet = slotItem(bare.changes, 'Amulet'), name = ANOINT.exec(amulet?.text ?? '')?.[1]?.trim(), old = slotItem(itemKit(args), 'Amulet'), next = slotItem(itemKit(nextArgs), 'Amulet');
  if (name && old.text !== next.text && withAnoint(old.text, name) === amulet.text) return { changes: withItems(bare.changes, { Amulet: { ...next, text: withAnoint(next.text, name) } }), slots: [...first.slots, ...bare.slots, 'Amulet'] };
  return { changes: bare.changes, slots: [...first.slots, ...bare.slots] };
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
  const next = swapLayeredKit(finalChanges, args, { ...args, fill });
  const r = next.slots.length ? ctx.batch(file, [next.changes], budget).get?.(next.changes) : null;
  const deficit = o => ELEMENTS.reduce((n, e) => n + short(o, e), 0);
  const ok = r && !r.error && deficit(r.output) < deficit(final.output) && !layerBreaksMana(valueOf(r), valueOf(final)) && !layerBreaksCost(valueOf(r), valueOf(final));
  const step = { step: 'resistances', missing, taken: !!ok, slots: next.slots, deficit_before: deficit(final.output), deficit_after: ok ? deficit(r.output) : null };
  if (!ok) return { final, finalChanges, step };
  row.kit_fill = fill; proto.kitArgs = { ...args, fill };
  return { final: r, finalChanges: next.changes, step };
}

// A small life cost without recovery (a mastery, The Covenant, Lifetap) is paid by life regeneration on the rares.
export function repairLifeCost({ ctx, file, final, finalChanges, proto, row, budget }) {
  const before = valueOf(final);
  if (!(before.life < 0)) return { final, finalChanges, step: null };
  const args = proto.kitArgs, tried = [];
  for (const count of [1, 2, 4]) {
    if (budget.left() < 1) break;
    const kitArgs = { ...args, first: [...(args.first ?? []), { type: 'LifeRegeneration', count }] }, next = swapLayeredKit(finalChanges, args, kitArgs);
    if (!next.slots.length) continue; // the kit already gives this much: a higher count may still change it
    const r = ctx.batch(file, [next.changes], budget).get?.(next.changes); if (!r || r.error) continue;
    const v = valueOf(r); tried.push({ items: count, life: Math.round(v.life * 10) / 10 });
    if (v.life < 0 || layerBreaksMana(v, before) || layerBreaksCost(v, before) || v.unmet > before.unmet || missingResists(r.output).length > missingResists(final.output).length) continue;
    row.kit_first = kitArgs.first; proto.kitArgs = kitArgs;
    return { final: r, finalChanges: next.changes, step: { step: 'life_cost', before: Math.round(before.life * 10) / 10, after: Math.round(v.life * 10) / 10, items: count, taken: true } };
  }
  return { final, finalChanges, step: { step: 'life_cost', before: Math.round(before.life * 10) / 10, taken: false, tried } };
}

// A later layer (a unique, a regrown tree) can leave an attribute requirement unmet: the rares give up affixes for it.
const ATTRIBUTE = { str: 'Strength', dex: 'Dexterity', int: 'Intelligence' };
export function repairAttributes({ ctx, file, final, finalChanges, proto, row, budget }) {
  const before = valueOf(final), need = unmetAttrs(final); let found = null;
  if (!need.length) return { final, finalChanges, step: null };
  const args = proto.kitArgs, tried = [];
  for (const count of [1, 2, 3, 5]) {
    if (budget.left() < 1) break;
    const kitArgs = { ...args, first: [...need.map(a => ({ type: ATTRIBUTE[a], count })), ...(args.first ?? [])] }, next = swapLayeredKit(finalChanges, args, kitArgs);
    if (!next.slots.length) continue; // the kit already gives this much: a higher count may still change it
    const r = ctx.batch(file, [next.changes], budget).get?.(next.changes); if (!r || r.error) continue;
    const v = valueOf(r); tried.push({ items: count, unmet: unmetAttrs(r) });
    if (v.unmet || layerBreaksCost(v, before) || missingResists(r.output).length > missingResists(final.output).length) continue;
    const hit = { r, v, changes: next.changes, kitArgs, count };
    if (!layerBreaksMana(v, before)) { found = hit; break; }
    if (!found || v.sustain > found.v.sustain) found = hit; // the mana repair runs after this one and can still pay for it
  }
  if (found) {
    row.kit_first = found.kitArgs.first; proto.kitArgs = found.kitArgs;
    return { final: found.r, finalChanges: found.changes, step: { step: 'attributes_late', need, items: found.count, resolved: true, gain_pct: layerGain(found.v, before) } };
  }
  return { final, finalChanges, step: { step: 'attributes_late', need, resolved: false, tried } };
}
