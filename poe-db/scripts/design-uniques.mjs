// Plan revision 5, phase 3: uniques the corpus builds of the skill wear (design-hints), probed by PoB against the
// generated kit slot they replace. A unique is taken only when it beats the kit item (decideLayer: DPS% + EHP%, mana
// and attribute guards) and fits the request budget; the taken set is confirmed by one combined run. Prices come from
// the dated poe.ninja snapshot (lowest line of the name, a floor); a unique with no price line is probed only without
// a budget. Weapons: a two-handed unique empties the off-hand slot.
import { QUALITY_SLOTS } from './design-kit.mjs';
import { generateUniqueCandidates, uniquesCatalog, withAnoint, anointOptions } from './analysis-candidates.mjs';
import { uniqueFloorLookup, budgetChaos } from './delivery-pricing.mjs';
import { decideLayer, layerRecord, layerGain, valueOf, withItems, slotItem, carriesCurseSlot, rankAnoints, layerBreaksMana, layerBreaksCost } from './design-layers.mjs';
import { missingResists, swapLayeredKit } from './design-gear.mjs';
import fs from 'node:fs';
import { runPob } from './pob.mjs';
import { fillCurseSlots } from './design-utility.mjs';
const ANOINT_LINE = /^(?:\{[^}]*\})*Allocates (.+)$/m;
export const UNIQUE_RESIST_REPROBES = 4;
const FIXED_CURSE_LIMIT = /Curse Limit is equal/i;
export const CURSE_LIMIT_LINE = /Curse Limit is|apply an additional Curse|can have 1 additional Curse/i;

export const UNIQUE_SLOTS = ['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Belt', 'Amulet', 'Ring 1', 'Ring 2', 'Weapon 1', 'Weapon 2'];
export const HINT_UNIQUE_SHARE = 0.15, HINT_UNIQUES_MAX = 8, UNIQUE_BUDGET_SHARE = 0.5;
const TWO_HANDED = /Two Hand|Staff|Bow|Warstaff/i;

// Candidate list from hints: slot -> top names (share >= HINT_UNIQUE_SHARE), the ring slot pair shares one list.
export function hintUniqueTargets(hints, { maxPerSlot = 2 } = {}) {
  const out = [];
  for (const [slot, list] of Object.entries(hints?.uniques ?? {})) {
    if (!UNIQUE_SLOTS.includes(slot)) continue;
    for (const u of list.filter(u => u.share >= HINT_UNIQUE_SHARE).slice(0, maxPerSlot)) { const name = ordinaryName(u.name); if (!out.some(o => o.name === name)) out.push({ slot, name, share: u.share, ...(name === u.name ? {} : { hinted_as: u.name }) }); }
  }
  return out.sort((a, b) => b.share - a.share).slice(0, HINT_UNIQUES_MAX);
}

// PoB has no text for Foulborn copies: the ordinary unique of the same name is probed instead (its own lines, its own price).
export const ordinaryName = name => String(name).replace(/^Foulborn /, '');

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
// Optional cold start. Only fixed text is a retrieval signal. The candidate
// generator checks current variants and the trial still pays the displaced slot.
export function catalogTargets(rows,axes,family,limit=8){
  const slots={Bow:'Weapon 1',Quiver:'Weapon 2',Amulet:'Amulet',Ring:'Ring 1',Belt:'Belt',
    Helmet:'Helmet',Gloves:'Gloves',Boots:'Boots','Body Armour':'Body Armour'};
  const candidates=[];
  for(const item of rows){
    const slot=slots[item.item_class],text=item.effects?.explicit_fixed;
    if(!slot||!text||item.availability?.status!=='source_asserted_obtainable')continue;
    if(slot.startsWith('Weapon')&&family!=='Bow')continue;
    if(/has no sockets|cannot have sockets/i.test(text))continue;
    const matches=axes.filter(a=>a.pattern.test(text));
    const quiver=family==='Bow'&&item.item_class==='Bow'&&/bonuses gained from.*quiver/i.test(text);
    if(!quiver&&!matches.some(a=>a.axis.startsWith('target:')))continue;
    candidates.push({name:item.name,slot,source:'fixed_catalog_text',axes:matches.map(a=>a.axis),
      score:(quiver?10:0)+matches.reduce((v,a)=>v+a.weight,0)});
  }
  const picked=[];
  for(const c of candidates.sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name))){
    if(picked.length>=limit)break;
    if(!picked.some(x=>x.name===c.name)&&picked.filter(x=>x.slot===c.slot).length<2)picked.push(c);
  }
  return picked;
}
export function probeHintUniques({ ctx, file, final, finalChanges, row, request, budget, proto = null, gems = null }) {
  const targets = request.constraints?.uniques==='catalog'
    ?catalogTargets(uniquesCatalog(),proto?.kitArgs?.axes??[],row.family):hintUniqueTargets(row.hints);
  if (!targets.length) return { final, finalChanges, layers: [layerRecord('uniques', false, null, 'generated rare kit', 'no unique used by corpus builds of the skill', { decided_by: 'no_option' })] };
  const cap = budgetChaos(request).chaos ?? null;
  const prices = (() => { try { return uniqueFloorLookup(); } catch { return null; } })();
  const catalog = uniquesCatalog();
  const variants = [], skipped = [];
  try {
    for (const t of targets) {
      const slot = t.slot === 'Ring 2' ? 'Ring 1' : t.slot;
      if (!slotItem(finalChanges, slot)) { skipped.push({ ...t, reason: 'slot not in the kit' }); continue; }
      let cands = [];
      try { cands = generateUniqueCandidates({ file, slot, search: t.name, mainGem: row.skill }).candidates.filter(c => c.generated?.name === t.name).slice(0, 2); } catch (e) { skipped.push({ ...t, reason: String(e.message).slice(0, 120) }); continue; }
      if (!cands.length) { skipped.push({ ...t, reason: 'no 3.30 obtainable variant with PoB text' }); continue; }
      const floor = prices?.floor(t.name) ?? null, fit = affordable(floor, cap);
      if (!fit.ok) { skipped.push({ ...t, floor, reason: fit.reason }); continue; }
      const twoHanded = slot === 'Weapon 1' && row.family!=='Bow' && catalog.some(r => r.name === t.name && TWO_HANDED.test(r.item_class ?? ''));
      for (const c of cands) {
        const raw = c.changes.replace_items[0], text0 = QUALITY_SLOTS.has(slot) ? withQuality(raw.text) : raw.text;
        // The kit amulet's anoint (any, the second-curse slot included) moves to a unique amulet.
        const anoint = slot === 'Amulet' ? ANOINT_LINE.exec(slotItem(finalChanges, slot).text ?? '')?.[1]?.trim() : null;
        const item = { ...raw, slot, text: (anoint && withAnoint(text0, anoint)) || text0 };
        variants.push({ ...t, slot, floor, label: c.label, item, twoHanded, changes: withItems(finalChanges, { [slot]: item, ...(twoHanded && slotItem(finalChanges, 'Weapon 2') ? { 'Weapon 2': null } : {}) }) });
      }
    }
  } finally { prices?.close(); }
  if (!variants.length) return { final, finalChanges, layers: [layerRecord('uniques', false, null, 'generated rare kit', 'hinted uniques not probed: ' + skipped.map(s => `${s.name} (${s.reason})`).join('; '), { decided_by: 'no_option', skipped })] };
  const res = ctx.batch(file, variants.map(v => v.changes), budget);
  const v0 = valueOf(final);
  let probes = variants.map(v => { const r = res.get?.(v.changes); return r && !r.error ? { ...v, r, ...decideLayer(valueOf(r), v0) } : { ...v, r: null, taken: false, gain: null, guard: r?.error ? 'PoB error' : 'not probed (calculation budget)' }; });
  // An item that raises the curse limit (Anathema) is worth its slot only with the curses it allows: judged as one package.
  if (gems) probes = probes.map(p => {
    if (!p.r || !CURSE_LIMIT_LINE.test(p.item.text) || budget.left() < 2) return p;
    // EnemyCurseLimit is in the full output only.
    budget.take(1); const limit = runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: p.changes, full: true }).output?.EnemyCurseLimit;
    const f = fillCurseSlots({ ctx, file, run: p.r, limit, changes: p.changes, row, request, gems, budget });
    return f.taken.length ? { ...p, r: f.run, changes: f.changes, curses: f.taken, ...decideLayer(valueOf(f.run), v0) } : p;
  });
  // A unique takes the resistances of the rare it replaced. A unique that leaves a resistance short is probed again
  // with the remaining rares filling it (as repairResists does on the finished build), so it is judged on a capped kit.
  const args = proto?.kitArgs;
  if (args) {
    const short = probes.filter(p => p.r && missingResists(p.r.output).length && p.gain && !(p.taken && p.gain.total > 0) && p.gain.dps_pct > 0)
      .sort((a, b) => b.gain.dps_pct - a.gain.dps_pct).slice(0, UNIQUE_RESIST_REPROBES);
    const fixes = short.map(p => { const fill = [...new Set([...missingResists(p.r.output).map(e => e + 'Resistance'), 'AllResistances', ...(args.fill ?? [])])], next = swapLayeredKit(p.changes, args, { ...args, fill }); return next.slots.length ? { p, changes: next.changes, fill } : null; }).filter(Boolean);
    if (fixes.length && budget.left() >= fixes.length) {
      const res2 = ctx.batch(file, fixes.map(x => x.changes), budget);
      for (const x of fixes) { const r2 = res2.get?.(x.changes), d = r2 && !r2.error ? decideLayer(valueOf(r2), v0) : null, better = d && d.gain.total > x.p.gain.total;
        probes = probes.map(p => p === x.p ? { ...p, resist_refill: { gain: d?.gain ?? null, used: !!better }, ...(better ? { r: r2, ...d, changes: x.changes, kitFill: x.fill } : {}) } : p); }
    }
  }
  // Best positive unique per slot, then all of them together; the combined set replaces the kit only if it beats it.
  const best = new Map();
  for (const p of probes.filter(p => p.r && p.taken && p.gain.total > 0).sort((a, b) => b.gain.total - a.gain.total)) if (!best.has(p.slot)) best.set(p.slot, p);
  let changes = finalChanges, r = final;
  const chosen = [...best.values()];
  let fill = null;
  if (chosen.length > 1 && budget.left() > 0) {
    const cursed = chosen.find(p => p.curses);
    let c = cursed ? { ...finalChanges, skills: cursed.changes.skills } : finalChanges;
    for (const p of chosen) c = withItems(c, { [p.slot]: p.item, ...(p.twoHanded && slotItem(c, 'Weapon 2') ? { 'Weapon 2': null } : {}) });
    // The rares left in the kit carry the resistances every refilled unique needed.
    const union = [...new Set(chosen.flatMap(p => p.kitFill ?? []).filter(x => /Resistance/.test(x)))];
    const cFill = union.length ? [...new Set([...union, ...(args.fill ?? [])])] : null;
    if (cFill) c = swapLayeredKit(c, args, { ...args, fill: cFill }).changes;
    const rc = ctx.batch(file, [c], budget).get?.(c);
    if (rc && !rc.error && decideLayer(valueOf(rc), v0).taken && layerGain(valueOf(rc), v0).total >= chosen[0].gain.total) { changes = c; r = rc; fill = cFill; }
    else chosen.splice(1);
  } else chosen.splice(1);
  if (chosen.length === 1) { changes = chosen[0].changes; r = chosen[0].r; fill = chosen[0].kitFill ?? null; }
  if (fill) { proto.kitArgs = { ...args, fill }; row.kit_fill = fill; }
  const taken = changes !== finalChanges;
  if (proto && taken) proto.uniques = chosen.map(p => ({ name: p.name, slot: p.slot, twoHanded: p.twoHanded, curses: (p.curses ?? []).map(x => x.gem) }));
  // A fixed curse limit (Anathema) does not add Whispers of Doom: the amulet anoint is free for anything else.
  let freedAnoint = null;
  const amulet = slotItem(changes, 'Amulet');
  if (proto && taken && chosen.some(p => FIXED_CURSE_LIMIT.test(p.item.text)) && amulet && carriesCurseSlot(amulet.text)) {
    proto.curse_free = true;
    const list = rankAnoints(anointOptions({ amulet: amulet.text, allocated: new Set((changes.tree?.allocate ?? []).map(String)) }).options, proto, row).slice(0, Math.max(0, budget.left()))
      .map(x => ({ name: x.a.name, c: withItems(changes, { Amulet: { ...amulet, text: withAnoint(amulet.text, x.a.name) } }) }));
    const resA = list.length ? ctx.batch(file, list.map(x => x.c), budget) : null, now = valueOf(r);
    const top = list.map(x => { const y = resA.get?.(x.c); return y && !y.error ? { ...x, y, gain: layerGain(valueOf(y), now) } : null; })
      .filter(x => x && x.gain.total > 0 && !layerBreaksMana(valueOf(x.y), now) && !layerBreaksCost(valueOf(x.y), now) && valueOf(x.y).unmet <= now.unmet).sort((a, b) => b.gain.total - a.gain.total)[0];
    if (top) { changes = top.c; r = top.y; freedAnoint = { name: top.name, gain: top.gain, probes: list.length }; }
  }
  return { final: r, finalChanges: changes, unparsed: taken ? uniqueUnparsed(r, chosen.map(p => p.slot)) : [], layers: [layerRecord('uniques', taken, taken ? layerGain(valueOf(r), v0) : null, 'generated rare kit item in the same slot',
    taken ? `taken: ${chosen.map(p => `${p.name} in ${p.slot}${p.curses ? ' with ' + p.curses.map(x => x.gem).join(', ') : ''} (${p.gain.total >= 0 ? '+' : ''}${p.gain.total}%, floor ${p.floor == null ? 'unknown' : Math.round(p.floor) + 'c'})`).join(', ')}` : 'no hinted unique beat the kit item',
    { ...(freedAnoint ? { freed_anoint: freedAnoint } : {}), probes: probes.map(p => ({ name: p.name, ...(p.hinted_as ? { hinted_as: p.hinted_as } : {}), slot: p.slot, share: p.share, floor: p.floor, taken: chosen.includes(p), gain: p.gain, guard: p.guard, ...(p.curses ? { curses: p.curses } : {}), ...(p.resist_refill ? { resist_refill: p.resist_refill } : {}) })), skipped })] };
}
