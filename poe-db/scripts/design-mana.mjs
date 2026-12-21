// Mana repair of a generated prototype: the last step, on the finished build (user rule, docs/BUILDING.md).
// Sources are tried class by class in the user's order: leech, cost reduction, regeneration, Eldritch Battery last.
// Measures accumulate: each one is confirmed by PoB on top of the previous ones, and the next class is opened only
// when the current one has nothing acceptable left. The first pass accepts cheap measures only (the loss is bounded by
// the share of the deficit closed); the second pass allows expensive ones. The main link never loses a support gem:
// a cost support may only replace another support.
import { valueOf, layerGain, layerBreaksCost, sustainOf, slotItem, withItems, regrowWith, manaFamily, bestDps, carriesCurseSlot } from './design-layers.mjs';
import { itemKit } from './design-kit.mjs';
import { swapLayeredKit, missingResists } from './design-gear.mjs';
import { freeSockets, placeFor } from './design-utility.mjs';
import { sustainComponents } from './corpus-norms.mjs';
import { anointOptions, withAnoint } from './analysis-candidates.mjs';

const round = (v, d = 1) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
export const MANA_CLASSES = ['leech', 'cost', 'regeneration', 'eldritch_battery'];
export const MANA_PASSES = [{ name: 'cheap', loss: 25 }, { name: 'any', loss: 80 }]; // % DPS+EHP allowed for closing the whole deficit
export const MANA_MIN_DPS = 0.6; // of the damage before the repair

// Pure: source class of a mana line; null when the line is not a mana source of a continuously used skill.
export function manaClass(text) {
  const t = String(text).toLowerCase();
  if (/flask|minion|totems? |brand|curse|warcr|reserv|when you|if you|while |per \d/.test(t)) return null;
  if (/leech\w* as mana|mana leech/.test(t)) return 'leech';
  if (/(reduced|less) (total )?mana cost|mana cost efficiency|(^|\s)cost efficiency|to total mana cost/.test(t)) return 'cost';
  return /mana regeneration rate|regenerate .*\bmana\b.* per second/.test(t) ? 'regeneration' : null;
}
const size = text => [...String(text).matchAll(/\d+(?:\.\d+)?/g)].reduce((n, m) => n + Number(m[0]), 0);

// Pure: best acceptable measure. rows: [{v, gain, ok}] with v = valueOf(run), gain against the current build.
export function pickManaMeasure(rows, now, start, pass) {
  const deficit = -now.sustain, full = -start.sustain;
  const good = rows.filter(r => r.ok && r.v.sustain > now.sustain + Math.max(0.5, full * 0.02) && r.v.dps >= start.dps * MANA_MIN_DPS)
    .map(r => ({ ...r, closed: Math.min(1, (r.v.sustain - now.sustain) / deficit), loss: Math.max(0, -r.gain.total) }))
    .filter(r => r.loss <= 1 + pass.loss * r.closed);
  const done = good.filter(r => r.v.sustain >= 0).sort((a, b) => b.gain.total - a.gain.total);
  return done[0] ?? good.sort((a, b) => (b.closed * pass.loss - b.loss) - (a.closed * pass.loss - a.loss))[0] ?? null;
}

// Pure: changes with the kit item back in the slot of a taken unique; the curses its limit paid for leave with it. The
// amulet keeps its anoint, except that the second-curse package gets its Whispers of Doom back. null: the slot was changed since, or a two-handed unique emptied the off-hand.
export function giveBackUnique(changes, u, kitItem, proto = {}) {
  const now = slotItem(changes, u.slot);
  if (!kitItem || u.twoHanded || !now?.text.includes(u.name)) return null;
  const anoint = /^(?:\{[^}]*\})*Allocates (.+)$/m.exec(now.text)?.[1]?.trim();
  const item = anoint && u.slot === 'Amulet' ? { ...kitItem, text: withAnoint(kitItem.text, anoint) ?? kitItem.text } : kitItem;
  const gone = new Set(u.curses ?? []);
  let out = withItems(changes, { [u.slot]: item });
  const amulet = slotItem(out, 'Amulet');
  if (gone.size && proto.curse_package && !carriesCurseSlot(amulet?.text)) {
    const text = amulet && withAnoint(amulet.text, 'Whispers of Doom');
    if (text) out = withItems(out, { Amulet: { ...amulet, text } }); else gone.add(proto.curse_package);
  }
  return gone.size ? { ...out, skills: { ...out.skills, add_groups: out.skills.add_groups.filter(g => !(g.gems.length === 1 && gone.has(g.gems[0].name))) } } : out;
}

export function manaCandidates({ ctx, cls, t, gems, row, request, proto, finalChanges, comps }) {
  const out = [], push = (key, label, changes, after = null) => changes && out.push({ key, label, changes, after });
  const args = proto.kitArgs, attack = proto.gem.types.includes('Attack'), groups = finalChanges.skills.add_groups, allocated = new Set((finalChanges.tree?.allocate ?? []).map(String));
  const kit = (key, label, next) => {
    const kitArgs = { ...args, ...next }; let { changes, slots } = swapLayeredKit(finalChanges, args, kitArgs);
    // The eldritch layer may have removed the helmet implicits: a cost implicit brings them back.
    if (next.eldritch) { const bare = slotItem(itemKit({ ...args, axes: null }), 'Helmet'), helmet = slotItem(itemKit(kitArgs), 'Helmet'); if (slotItem(changes, 'Helmet')?.text === bare?.text && helmet.text !== bare.text) { changes = withItems(changes, { Helmet: helmet }); slots = [...slots, 'Helmet']; } }
    if (slots.length) push(key, `${label} (${[...new Set(slots)].join(', ')})`, changes, () => { proto.kitArgs = kitArgs; if (kitArgs.first) row.kit_first = kitArgs.first; });
  };
  const first = (type, label) => { for (const count of [1, 3]) kit(`kit:${type}:${count}`, `${label} on ${count} item(s)`, { first: [...(args.first ?? []), { type, count }] }); };
  const bench = (type, label) => { for (const count of [1, 2, 3]) kit(`bench:${type}:${count}`, `${label} on ${count} item(s)`, { bench: [{ type, count }] }); };
  // A taken unique goes back to the kit rare of its slot (which carries the resource affixes of the earlier steps).
  if (cls === 'cost' || cls === 'regeneration') for (const u of proto.uniques ?? []) {
    const c = giveBackUnique(finalChanges, u, slotItem(itemKit(args), u.slot), proto);
    push('unique:' + u.name, `the kit rare instead of ${u.name} in ${u.slot}`, c, () => { proto.uniques = proto.uniques.filter(x => x !== u); if (u.curses.length) proto.curse_free = false; });
  }
  if (cls === 'leech') {
    if (!attack) return [];
    if (!args.manaLeech) kit('kit:leech', 'mana leech on weapon and rings', { manaLeech: true });
    first('ManaLeechPermyriad', 'mana leech');
  }
  if (cls === 'cost') {
    const channel = proto.gem.types.includes('Channel');
    bench(channel ? 'ManaCostTotalChannelled' : 'ManaCostTotalNonChannelled', 'bench craft: flat mana cost');
    bench('ManaAndManaCostEfficiency', 'bench craft: mana and cost efficiency');
    if (args.axes?.length && args.eldritch?.Helmet !== 'ManaCostEfficiency') kit('eldritch:cost', 'helmet implicit: mana cost efficiency', { eldritch: { Helmet: 'ManaCostEfficiency' } });
    const main = groups[0], insp = [...gems.values()].find(g => g.name === 'Inspiration' && g.is_support && g.pob_known);
    if (insp && !main.gems.some(x => x.name === 'Inspiration')) main.gems.slice(1).forEach((old, i) => push('support:Inspiration', `Inspiration instead of ${old.name}`,
      { ...finalChanges, skills: { ...finalChanges.skills, add_groups: [{ ...main, gems: main.gems.map((x, j) => j === i + 1 ? ctx.gemSpec(insp) : x) }, ...groups.slice(1)] } }));
  }
  if (cls === 'regeneration') {
    first('ManaRegeneration', 'mana regeneration');
    first('IncreasedMana', 'maximum mana');
    const g = [...gems.values()].find(x => x.name === 'Clarity' && !x.is_support && x.pob_known);
    if (g && !groups.some(x => x.gems.some(y => y.name === 'Clarity'))) {
      const gem = ctx.gemSpec(g), put = (list, slot, label) => ({ ...finalChanges, skills: { ...finalChanges.skills, add_groups: [...list, { label, slot, gems: [gem] }] } });
      const slot = placeFor(freeSockets(finalChanges), 1); if (slot) push('active:Clarity', 'Clarity in a free socket', put(groups, slot, 'Sustain'));
      const byName = new Map([...gems.values()].map(x => [x.name, x]));
      for (const old of groups.slice(1).filter(x => x.gems.length === 1 && byName.get(x.gems[0].name)?.types?.includes('HasReservation'))) push('active:Clarity', `Clarity instead of ${old.gems[0].name}`, put(groups.filter(x => x !== old), old.slot, old.label ?? 'Sustain'));
    }
  }
  if (cls === 'eldritch_battery') {
    const n = [...t.nodes.values()].find(x => x.type === 'keystone' && x.name === 'Eldritch Battery' && !x.ascendancy && x.eligibility === 'tree_defined');
    if (n && !allocated.has(String(n.id))) { const g = regrowWith({ ctx, row, request, t, gems, proto, finalChanges }, [n.id]); push('keystone:Eldritch Battery', 'keystone Eldritch Battery (tree regrown around it)', g.c, () => { proto.force = [...(proto.force ?? []), n.id]; proto.tree = g.p.tree; }); }
    return out;
  }
  // Masteries of the allocated groups: one more effect only in place of another, the point total is unchanged.
  const taken = finalChanges.tree?.masteries ?? [];
  if (taken.length && ctx.masteryCandidates) for (const m of ctx.masteryCandidates(t, allocated).filter(x => manaClass(x.text) === cls && !taken.some(y => y.effect === x.effect))) {
    const same = taken.find(y => Number(y.node) === Number(m.node)), text = y => t.nodes.get(Number(y.node))?.mastery_effects?.find(e => e.effect === y.effect)?.stats.join(' / ') ?? '';
    for (const old of same ? [same] : taken.filter(y => !manaClass(text(y))).slice(-2)) push(`mastery:${m.effect}`, `mastery ${m.name}: ${m.text} instead of ${text(old) || 'another effect'}`, { ...finalChanges, tree: { ...finalChanges.tree, masteries: [...taken.filter(y => y !== old), { node: m.node, effect: m.effect }] } });
  }
  const amulet = slotItem(finalChanges, 'Amulet');
  if (amulet && withAnoint(amulet.text, 'X')) {
    const lift = new Map((comps?.candidates ?? []).filter(c => c.kind === 'anoint').map(c => [c.name, c.lift]));
    const list = anointOptions({ amulet: amulet.text, allocated }).options.map(a => ({ a, lines: (a.stats ?? []).filter(s => manaClass(s) === cls) })).filter(x => x.lines.length)
      .sort((x, y) => (lift.get(y.a.name) ?? 0) - (lift.get(x.a.name) ?? 0) || size(y.lines.join(' ')) - size(x.lines.join(' ')) || x.a.name.localeCompare(y.a.name)).slice(0, 4);
    // An anoint that carries the second curse (utility package) gives its slot up only together with that curse group.
    const pkg = carriesCurseSlot(amulet.text) && !proto.curse_free ? proto.curse_package : null;
    const base = pkg ? { ...finalChanges, skills: { ...finalChanges.skills, add_groups: groups.filter(g => !(g.gems.length === 1 && g.gems[0].name === pkg)) } } : finalChanges;
    if (!carriesCurseSlot(amulet.text) || pkg || proto.curse_free) for (const { a } of list) push(`anoint:${a.name}`, `anoint ${a.name}${pkg ? ` (drops the second curse ${pkg})` : ''}`, withItems(base, { Amulet: { ...amulet, text: withAnoint(amulet.text, a.name) } }), pkg ? () => { proto.curse_package = null; } : undefined);
  }
  return out;
}

// Each unique takes away a rare the repair works with, so a set of them can be unpayable whatever the repair does, and the
// repair learns it only when its calculations are gone. One run with the usual measures applied together answers it in
// advance; when the set cannot be paid for, a unique goes back: the one whose return pays at the smallest loss, else the
// one that closes most of the gap the measures leave (at least UNIQUE_GAP_SHARE; the repair has finer measures left).
export const UNIQUE_GAP_SHARE = 0.4;
// rows: [{sustain, gain:{total}}] with the measures applied, sustainAll < 0 for the whole set.
export function pickGiveBack(rows, sustainAll) {
  return rows.filter(x => x.sustain >= 0).sort((a, b) => b.gain.total - a.gain.total)[0]
    ?? rows.filter(x => x.sustain - sustainAll >= -sustainAll * UNIQUE_GAP_SHARE).sort((a, b) => b.sustain - a.sustain)[0] ?? null;
}
// Later rounds of a class probe again only its strongest measures of the former round (a measure seldom overtakes many
// others), so a deep deficit does not spend the whole budget on the same weak rows.
export const MANA_REPROBE = 8;
export const reprobeList = (list, rank) => !rank ? list : list.filter(x => !rank.has(x.key) || rank.get(x.key) < MANA_REPROBE);
export const PAY_BUNDLE = [['leech', 'kit:leech'], ['cost', 'eldritch:cost'], ['cost', 'bench:ManaAndManaCostEfficiency:3'], ['regeneration', 'kit:ManaRegeneration:3'], ['regeneration', 'active:Clarity'], ['cost', 'support:Inspiration']];
export function payBundle(args) {
  const proto = { ...args.proto, uniques: [] }, row = { ...args.row }; let c = args.finalChanges;
  for (const [cls, key] of PAY_BUNDLE) { const m = manaCandidates({ ...args, cls, proto, row, finalChanges: c, comps: null }).filter(x => x.key === key).at(-1); if (m) { c = m.changes; m.after?.(); } }
  return { c, kitArgs: proto.kitArgs, kitFirst: row.kit_first };
}
export function payableUniques({ ctx, file, row, request, t, gems, proto, budget, final, finalChanges }) {
  const uniques = proto.uniques ?? [], keep = { final, finalChanges, step: null };
  if (!(valueOf(final).sustain < 0) || !uniques.length || budget.left() < uniques.length + 1) return keep;
  const bundle = (c, p) => payBundle({ ctx, row, request, t, gems, proto: p, finalChanges: c }), whole = bundle(finalChanges, proto).c;
  const all = ctx.batch(file, [whole], budget).get?.(whole);
  if (!all || all.error || sustainOf(all) >= 0) return keep;
  const backs = uniques.map(u => { const c = giveBackUnique(finalChanges, u, slotItem(itemKit(proto.kitArgs), u.slot), proto), p = { ...proto, curse_free: u.curses.length ? false : proto.curse_free }; return c ? { u, c, b: bundle(c, p) } : null; }).filter(Boolean);
  const res = backs.length ? ctx.batch(file, backs.map(x => x.b.c), budget) : null;
  const rows = backs.map(x => { const r = res.get?.(x.b.c); return r && !r.error ? { ...x, r, sustain: sustainOf(r), gain: layerGain(valueOf(r), valueOf(all)) } : null; }).filter(Boolean);
  const pick = pickGiveBack(rows, sustainOf(all));
  const step = { step: 'unique_payable', sustain_with_measures: round(sustainOf(all)), without: rows.map(x => ({ name: x.u.name, sustain: round(x.sustain), gain_pct: x.gain.total })), given_back: null };
  if (!pick) return { ...keep, step };
  // The repair goes on from the measures already calculated together: their single rounds would spend the budget again.
  const r = pick.r;
  if (!valueOf(r).payable || layerBreaksCost(valueOf(r), valueOf(final)) || valueOf(r).unmet > valueOf(final).unmet || missingResists(r.output).length > missingResists(final.output).length) return { ...keep, step: { ...step, rejected: pick.u.name } };
  proto.uniques = uniques.filter(x => x !== pick.u); if (pick.u.curses.length) proto.curse_free = false;
  proto.kitArgs = pick.b.kitArgs; row.kit_first = pick.b.kitFirst;
  return { final: r, finalChanges: pick.b.c, start: final, step: { ...step, given_back: pick.u.name, slot: pick.u.slot, sustain_after: round(pick.sustain), gain_pct: layerGain(valueOf(r), valueOf(final)) } };
}

export function repairManaLast({ ctx, file, row, request, t, gems, proto, budget, final, finalChanges, cards = null, startRun = null }) {
  const steps = [];
  if (!(valueOf(final).sustain < 0)) return { final, finalChanges, steps, rounds: 0 };
  const start = valueOf(startRun ?? final); // the run before a unique was given back, when one was
  let comps = null; try { comps = sustainComponents({ cards: cards ?? undefined, family: manaFamily(proto.gem) }); } catch { /* corpus order is only a hint */ }
  let rounds = 0; const tried = [], ranks = new Map();
  for (const pass of MANA_PASSES) for (const cls of MANA_CLASSES) {
    while (sustainOf(final) < 0 && budget.left() > 0) {
      const now = valueOf(final), miss = missingResists(final.output).length;
      const list = reprobeList(manaCandidates({ ctx, cls, t, gems, row, request, proto, finalChanges, comps }), ranks.get(cls));
      if (!list.length) break;
      const res = ctx.batch(file, list.map(x => x.changes), budget);
      const rows = list.map(x => { const r = res.get?.(x.changes); if (!r || r.error) return null; const v = valueOf(r);
        return { ...x, r, v, gain: layerGain(v, now), ok: v.payable && !layerBreaksCost(v, now) && v.unmet <= now.unmet && missingResists(r.output).length <= miss && (r.output?.LifeUnreserved ?? 1) > 0 }; }).filter(Boolean);
      rounds++;
      const order = [...rows].sort((a, b) => Number(b.ok) - Number(a.ok) || b.v.sustain - a.v.sustain), seen = new Map(ranks.get(cls) ?? []);
      let n = 0; const fresh = new Map(); for (const x of order) if (!fresh.has(x.key)) fresh.set(x.key, n++);
      ranks.set(cls, new Map([...[...seen].filter(([k]) => !fresh.has(k)).map(([k]) => [k, MANA_REPROBE]), ...fresh]));
      const pick = pickManaMeasure(rows, now, start, pass);
      if (!pick) { tried.push({ pass: pass.name, class: cls, probes: rows.length, best: round(Math.max(...rows.map(x => x.v.sustain), -Infinity)) }); break; }
      final = pick.r; finalChanges = pick.changes; pick.after?.();
      steps.push({ step: 'mana', pass: pass.name, class: cls, candidate: pick.key, change: pick.label, probes: rows.length, sustain_before: round(now.sustain), sustain_after: round(pick.v.sustain), gain_pct: pick.gain });
    }
    if (!(sustainOf(final) < 0)) break;
  }
  steps.push({ step: 'mana_result', sustained: sustainOf(final) >= 0, sustain_before: round(start.sustain), sustain_after: round(sustainOf(final)), dps_ratio: round(bestDps(final) / (start.dps || 1), 3), rounds, rejected: tried });
  return { final, finalChanges, steps, rounds };
}
