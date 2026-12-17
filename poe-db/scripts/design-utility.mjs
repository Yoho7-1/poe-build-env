// Utility gems around the main skill (plan revision 6, stage 3): corpus builds run about four reservations, a movement
// skill, often a curse or mark, a guard skill and a golem; the first generator pass adds at most two auras. Here the
// remaining sockets are filled one group at a time: every candidate is probed alone, then added in order of gain and
// confirmed on top of the previous ones. A group is never taken when it breaks mana, life reservation, attributes or
// the requested button limit. Buffs, curses and guards are counted as active, as PoB does: upkeep is not modelled.
import { runPob } from './pob.mjs';
import fs from 'node:fs';
import { valueOf, layerGain, layerRecord, cannotPay, slotItem, withItems } from './design-layers.mjs';
import { withAnoint } from './analysis-candidates.mjs';
import { itemKit } from './design-kit.mjs';
import { swapKit } from './design-gear.mjs';
import { unmetAttrs, layerBreaksCost } from './design-layers.mjs';
import { countButtons } from './design-blueprint.mjs';
import { socketCapacity } from './physical-sockets.mjs';

export const UTILITY_SLOTS = ['Gloves', 'Boots', 'Helmet', 'Weapon 2', 'Weapon 1'];
export const MIN_UTILITY_GAIN = 1; // percent (DPS + EHP): below it a gem is not worth a socket and a button
// Gems whose price is outside the score (DPS, EHP, mana of the main skill): allowed only when corpus builds near this
// skill really run them.
export const HIDDEN_COST = { 'Petrified Blood': 'stops life recovery above half life', 'Arcane Cloak': 'spends mana on every use', 'Blood and Sand': 'needs stance switching' };
export const HIDDEN_COST_SHARE = 0.25;
export const CURSE_SLOT_ANOINT = 'Whispers of Doom'; // +1 curse; anointable on any amulet
export const CURSE_PACKAGE_CALCS = 3; // kept from the single probes and the greedy pass for the second-curse package
// An aura refused for reservation joins an existing reservation group together with Enlighten (corpus 3.30: Enlighten in
// 45% of builds, linked to all auras). Enlighten next to the new aura alone frees too little, and Arrogance moved a 50% aura
// onto the whole life pool (PoB 16.12.2026), so neither is probed. Up to RESERVE_ROUNDS rounds of RESERVE_CANDIDATES.
export const RESERVE_ENABLER = 'Enlighten', RESERVE_CANDIDATES = 6, RESERVE_ROUNDS = 2;
export const RESERVATION_GUARD = 'reservation leaves too little mana or life';
// Tree notables with general (mana) reservation efficiency; without them a 50% aura rarely fits next to the first ones
// (Holy Flame Totem 16.12.2026: Anger needs Charisma + Sovereignty). Presage is herald-only but cheap near Templar/Witch.
export const RESERVE_NODES = ['Charisma', 'Sovereignty', 'Leader of the Pack', 'Champion of the Cause', 'Contemplative Meditation', 'Presage'];
export const RESERVE_TREE_AURAS = 2;
const EXCLUSIVE = new Set(['curse', 'guard', 'golem', 'banner', 'stance', 'warcry']);
// Self buffs without reservation that need no other entity; burning self-degeneration (Righteous Fire) is a build
// archetype, not a utility gem.
const BUFF_EXCLUDED = ['HasReservation', 'Travel', 'Minion', 'CreatesMinion', 'Damage', 'Link', 'CausesBurning', 'Aura', 'Guard'];

// Pure: which role an active gem can play beside the main skill; null = none.
export function utilityKind(g) {
  const t = new Set(g.types ?? []);
  if (g.is_support || t.has('Vaal') || g.tags?.includes('vaal') || /Royale$/.test(g.id ?? '')) return null;
  if (t.has('RemoteMined') || t.has('Trapped') || t.has('SummonsTotem')) return null;
  if (t.has('Mark')) return 'curse';
  if (t.has('Hex') && t.has('AppliesCurse')) return 'curse';
  if (t.has('Guard')) return 'guard';
  if (t.has('Golem')) return 'golem';
  if (t.has('Banner')) return 'banner';
  if (t.has('Stance')) return 'stance';
  if (t.has('Warcry')) return 'warcry'; // exert and buff: PoB measures uptime from cooldown and cast rate
  if (t.has('Buff') && t.has('Instant') && t.has('Cooldown') && !BUFF_EXCLUDED.some(x => t.has(x))) return 'buff';
  return t.has('HasReservation') ? 'reservation' : null;
}
// Free sockets per slot: item capacity (planning cap for items without a known base) minus gems already planned there.
const PLAN_CAP = { Helmet: 4, Gloves: 4, Boots: 4, 'Weapon 2': 3, 'Weapon 1': 3 };
export function freeSockets(changes, capacityOf = text => { const c = socketCapacity(text); return c.status === 'pass' ? c.max : null; }) {
  const groups = changes.skills?.add_groups ?? [];
  return Object.fromEntries(UTILITY_SLOTS.map(slot => {
    const item = slotItem(changes, slot);
    const cap = item ? capacityOf(item.text) ?? PLAN_CAP[slot] : 0;
    return [slot, Math.max(0, cap - groups.filter(g => g.slot === slot).reduce((n, g) => n + g.gems.length, 0))];
  }));
}
export const placeFor = (free, size) => UTILITY_SLOTS.find(s => free[s] >= size) ?? null;

// Movement skill: no number in PoB, so corpus frequency decides among gems the kit's weapon can use.
export function movementSkill(gems, hints, { weaponClass = null, shield = false } = {}) {
  const share = new Map((hints?.utility ?? []).map(h => [h.name, h.share]));
  const norm = s => String(s).toLowerCase().replace(/[^a-z]/g, '');
  return [...gems].filter(g => !g.is_support && g.pob_known && g.eligibility === 'released_in_client' && !g.types.includes('Vaal') && !g.tags?.includes('vaal') && !g.types.includes('CreatesMinion') && (g.types.includes('Travel') || g.types.includes('Blink')))
    .filter(g => !g.types.includes('RequiresShield') || shield)
    .filter(g => !g.weapon_restrictions?.length || (shield && g.weapon_restrictions.includes('Shield')) || (weaponClass && g.weapon_restrictions.some(w => norm(w) === norm(weaponClass))))
    .map(g => ({ g, share: share.get(g.name) ?? 0 })).sort((a, b) => b.share - a.share || (b.g.name === 'Frostblink') - (a.g.name === 'Frostblink') || a.g.name.localeCompare(b.g.name))[0] ?? null;
}

const ATTRIBUTES = 'attribute requirements unmet';
// Pure: may `next` replace `now`? gain is measured against `now`.
export function utilityVerdict(now, next, { payable = true, life = 1 } = {}) {
  const gain = layerGain(next, now);
  if (!payable || !(life > 0)) return { ok: false, gain, guard: RESERVATION_GUARD };
  if (next.sustain < Math.min(0, now.sustain) - 1) return { ok: false, gain, guard: 'it worsens mana sustain' };
  if (next.life < 0 && !(now.life < 0)) return { ok: false, gain, guard: 'it leaves the life cost unsustained' };
  if (next.unmet > now.unmet) return { ok: false, gain, guard: ATTRIBUTES };
  return { ok: gain.total >= MIN_UTILITY_GAIN, gain, guard: null };
}

function utilityTools(ctx, gems, request) {
  const all = [...gems.values()], spec = g => ctx.gemSpec(g);
  const byName = new Map(all.map(g => [g.name, g])), maxButtons = request.buttons?.max ?? null, avoid = new Set(request.avoid_themes ?? []);
  const typed = c => c.skills.add_groups.map(g => ({ ...g, gems: g.gems.map(x => ({ name: x.name, types: byName.get(x.name)?.is_support ? [] : byName.get(x.name)?.types ?? [], support_types: byName.get(x.name)?.is_support ? byName.get(x.name).types : [] })) }));
  const buttonsOk = c => maxButtons == null || countButtons(typed(c)).pressed <= maxButtons;
  const add = (c, label, list) => { const slot = placeFor(freeSockets(c), list.length); return slot ? { ...c, skills: { ...c.skills, add_groups: [...c.skills.add_groups, { label, slot, gems: list.map(spec) }] } } : null; };
  const judge = (now, x) => utilityVerdict(valueOf(now), valueOf(x), { payable: !cannotPay(x), life: x.output?.LifeUnreserved ?? 1 });
  return { all, spec, byName, maxButtons, avoid, typed, buttonsOk, add, judge };
}
export function probeUtilityGems({ ctx, file, final, finalChanges, proto = null, row, request, gems, budget }) {
  const { all, spec, byName, maxButtons, avoid, typed, buttonsOk, add, judge } = utilityTools(ctx, gems, request), alternative = 'the same build without the group';
  const has = new Set(finalChanges.skills.add_groups.flatMap(g => g.gems.map(x => x.name)));
  const taken = [], skipped = [];
  let c = finalChanges, r = final;
  // 1. movement: needed in play, confirmed by one run (attributes, errors), not by a gain.
  const weapon1 = slotItem(c, 'Weapon 1'), weapon2 = slotItem(c, 'Weapon 2');
  const moving = [...has].some(n => byName.get(n)?.types?.some(t => t === 'Travel' || t === 'Blink'));
  const move = moving ? null : movementSkill(all, row.hints, { weaponClass: weapon1 && !['caster', 'minion'].includes(row.family) ? row.family : null, shield: /Shield|Buckler/.test(weapon2?.text ?? '') });
  let mobility = moving ? 'present' : 'none';
  if (move && budget.left() > 0) {
    // The travel gem is levelled only as far as its attributes allow.
    for (const level of [20, 10, 1]) {
      const slot = placeFor(freeSockets(c), 1); if (!slot || budget.left() < 1) break;
      const c2 = { ...c, skills: { ...c.skills, add_groups: [...c.skills.add_groups, { label: 'Movement', slot, gems: [{ ...spec(move.g), level }] }] } };
      if (!buttonsOk(c2)) { mobility = 'button limit'; break; }
      budget.take(1); const r2 = runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: c2 });
      if (!r2.error && valueOf(r2).unmet <= valueOf(r).unmet && !layerBreaksCost(valueOf(r2), valueOf(r))) { c = c2; r = r2; mobility = move.g.name; break; }
    }
  }
  // 2. candidates, the ones corpus builds of the skill use first (a short budget tests those).
  const share = new Map((row.hints?.utility ?? []).map(h => [h.name, h.share])), blasphemy = byName.get('Blasphemy'), autoexertion = byName.get('Autoexertion');
  const occupied = new Set([...has].map(n => byName.get(n)).filter(Boolean).map(utilityKind).filter(k => EXCLUSIVE.has(k)));
  const cands = all.filter(g => g.pob_known && g.eligibility === 'released_in_client' && !has.has(g.name) && g.id !== row.gem).flatMap(g => {
    const kind = utilityKind(g); if (!kind || occupied.has(kind)) return [];
    if (avoid.has('minion') && (g.types.includes('Minion') || g.types.includes('CreatesMinion'))) return [];
    if (HIDDEN_COST[g.name] && (share.get(g.name) ?? 0) < HIDDEN_COST_SHARE) { skipped.push(`${g.name}: ${HIDDEN_COST[g.name]}, not in the score and rare in matched builds`); return []; }
    const one = { g, kind, name: g.name, list: [g] };
    if (kind === 'warcry' && autoexertion) return [{ ...one, name: g.name + ' + Autoexertion', list: [g, autoexertion] }, one];
    return kind === 'curse' && g.types.includes('Hex') && blasphemy ? [{ ...one, name: g.name + ' + Blasphemy', list: [g, blasphemy] }, one] : [one];
  }).map(x => ({ ...x, share: share.get(x.g.name) ?? 0 })).sort((a, b) => b.share - a.share || a.name.localeCompare(b.name));
  const variants = cands.map(x => ({ ...x, c: add(c, 'Utility', x.list) })).filter(x => x.c && buttonsOk(x.c));
  const confirmReserve = Math.min(20, Math.floor(budget.left() / 3)) + CURSE_PACKAGE_CALCS, res = ctx.batch(file, variants.map(v => v.c), budget.sub(budget.left() - confirmReserve));
  const probes = variants.map(v => { const x = res.get?.(v.c); return x && !x.error ? { ...v, ...judge(r, x), attrs: unmetAttrs(x) } : null; }).filter(Boolean);
  // 3. greedy: best first, each confirmed on top of what is already taken. Automatic groups win ties over pressed ones.
  const order = probes.filter(p => p.ok || p.guard === ATTRIBUTES).sort((a, b) => b.gain.total - a.gain.total || b.list.length - a.list.length);
  const greedy = (c, r, list, stop) => {
    const kinds = new Set(occupied), taken = [], skipped = [];
    for (const p of list) {
      if (p.gain.total < MIN_UTILITY_GAIN || kinds.has(p.kind) || taken.some(t => t.gem === p.g.name)) continue;
      const c2 = add(c, 'Utility ' + (taken.length + 1), p.list);
      if (!c2) { skipped.push(`${p.name}: no free socket`); continue; }
      if (!buttonsOk(c2)) { skipped.push(`${p.name}: button limit`); continue; }
      if (budget.left() < 1 + stop) { skipped.push(`${p.name}: calculation budget`); break; }
      const r2 = ctx.batch(file, [c2], budget).get?.(c2);
      if (!r2 || r2.error) continue;
      const v = judge(r, r2);
      if (!v.ok) { skipped.push(`${p.name}: ${v.guard ?? 'no gain on top of the taken groups'}`); continue; }
      taken.push({ gem: p.g.name, name: p.name, kind: p.kind, gain: v.gain, corpus_share: p.share }); c = c2; r = r2;
      if (EXCLUSIVE.has(p.kind)) kinds.add(p.kind);
    }
    return { c, r, taken, skipped };
  };
  // The best candidate stopped only by attributes: the kit gives up its least valuable affixes for that attribute on as
  // few items as work, and the whole set is compared with the set that needs no attribute.
  const blocked = order.find(p => p.guard === ATTRIBUTES && p.attrs.length === 1), reserve = blocked && proto ? Math.floor(budget.left() / 2) : 0;
  let pick = greedy(c, r, order.filter(p => p.ok), reserve + CURSE_PACKAGE_CALCS), attribute = null;
  if (reserve >= 4) {
    const args = proto.kitArgs, type = { str: 'Strength', dex: 'Dexterity', int: 'Intelligence' }[blocked.attrs[0]], plain = itemKit(args);
    for (const count of [1, 2, 3, 5]) {
      if (budget.left() < 3) break;
      const kitArgs = { ...args, first: [...(args.first ?? []), { type, count }] }, base = swapKit(c, plain, itemKit(kitArgs)).changes, probe = add(base, 'Utility 1', blocked.list);
      const x = probe ? ctx.batch(file, [probe], budget).get?.(probe) : null;
      if (!x || x.error || unmetAttrs(x).length) continue;
      const rb = ctx.batch(file, [base], budget).get?.(base); if (!rb || rb.error) break;
      const alt = greedy(base, rb, order, CURSE_PACKAGE_CALCS);
      if (alt.taken.length && layerGain(valueOf(alt.r), valueOf(pick.r)).total > 0) { pick = alt; attribute = { type, items: count }; proto.kitArgs = kitArgs; row.kit_first = kitArgs.first; }
      break;
    }
  }
  ({ c, r } = pick); taken.push(...pick.taken); skipped.push(...pick.skipped);
  // A second curse needs a curse slot, and a slot alone gains nothing, so they are probed as one package: the amulet
  // anoint Whispers of Doom with each of the best untaken curses (corpus 16.12.2026: Holy Flame Totem x1.64 from extra
  // curses). The later anoint layer may still replace the anoint when another one gains more.
  const amulet = slotItem(c, 'Amulet');
  if (taken.some(t => t.kind === 'curse') && amulet && withAnoint(amulet.text, CURSE_SLOT_ANOINT) && !/Allocates Whispers of Doom/.test(amulet.text)) {
    const anointed = withItems(c, { Amulet: { ...amulet, text: withAnoint(amulet.text, CURSE_SLOT_ANOINT) } });
    const second = order.filter(p => p.kind === 'curse' && !taken.some(t => t.gem === p.g.name) && p.list.length === 1).slice(0, 3)
      .map(p => ({ p, c: add(anointed, 'Utility ' + (taken.length + 1), p.list) })).filter(x => x.c && buttonsOk(x.c));
    if (second.length && budget.left() >= second.length) {
      const res2 = ctx.batch(file, second.map(x => x.c), budget);
      const best = second.map(x => { const y = res2.get?.(x.c); return y && !y.error ? { ...x, y, v: judge(r, y) } : null; }).filter(x => x?.v.ok).sort((a, b) => b.v.gain.total - a.v.gain.total)[0];
      if (best) { taken.push({ gem: best.p.g.name, name: `${best.p.g.name} + ${CURSE_SLOT_ANOINT} anoint`, kind: 'curse', gain: best.v.gain, corpus_share: best.p.share }); c = best.c; r = best.y; if (proto) proto.curse_package = best.p.g.name; }
      else skipped.push(`second curse with ${CURSE_SLOT_ANOINT}: no gain on top of the taken groups`);
    }
  }
  // Auras left out for reservation: probed later on the finished build (probeReservePackages), so that a package is
  // judged against what the later layers (Mind Over Matter, other keystones) do with the free mana.
  const reserveCandidates = probes.filter(p => p.kind === 'reservation' && (p.ok || p.guard === RESERVATION_GUARD) && p.gain.total >= MIN_UTILITY_GAIN && p.list.length === 1 && !taken.some(t => t.gem === p.g.name))
    .sort((a, b) => b.gain.total - a.gain.total).map(p => ({ gem: p.g.name, gain: p.gain.total, share: p.share }));
  const refused = probes.filter(p => !p.ok && !taken.some(t => t.gem === p.g.name) && p.guard && p.gain.total >= MIN_UTILITY_GAIN).sort((a, b) => b.gain.total - a.gain.total).slice(0, 8).map(p => `${p.name} (+${p.gain.total}%): ${p.guard}`);
  const total = taken.length ? layerGain(valueOf(r), valueOf(final)) : null;
  return { final: r, finalChanges: c, mobility, taken, reserveCandidates, layers: [layerRecord('utility', taken.length > 0, total, alternative,
    (taken.length ? `added ${taken.map(t => `${t.name} (+${t.gain.total}%)`).join(', ')}` : probes.length ? 'no utility gem improved the prototype within its resources' : 'not probed (calculation budget)') + (attribute ? `; ${attribute.type} on ${attribute.items} item(s) for them` : '') + `; movement: ${mobility}; buffs, curses and guards counted as active`,
    { decided_by: probes.length ? 'pob_probe' : variants.length ? 'budget' : 'no_option', movement: mobility, taken, attribute, skipped: skipped.slice(0, 12), refused, probed: probes.length, not_probed: variants.length - probes.length })] };
}

// Curse slots an item opened (Anathema): the best untaken curses, one per free slot, each judged on top of the former.
// free = curse limit of the run minus the curses already in the build.
export const CURSE_FILL_TRIED = 6, CURSE_FILL_MAX = 2;
export const freeCurseSlots = (limit, changes, byName) => Math.max(0, (limit ?? 1) - new Set(changes.skills.add_groups.flatMap(g => g.gems.map(x => x.name)).filter(n => !byName.get(n)?.is_support && byName.get(n)?.types?.includes('AppliesCurse'))).size);
export function fillCurseSlots({ ctx, file, run, limit, changes, row, request, gems, budget }) {
  const { all, byName, buttonsOk, add, judge } = utilityTools(ctx, gems, request);
  const has = new Set(changes.skills.add_groups.flatMap(g => g.gems.map(x => x.name))), share = new Map((row.hints?.utility ?? []).map(h => [h.name, h.share]));
  let free = Math.min(CURSE_FILL_MAX, freeCurseSlots(limit, changes, byName)), c = changes, r = run;
  let list = all.filter(g => !g.is_support && g.pob_known && g.eligibility === 'released_in_client' && !has.has(g.name) && utilityKind(g) === 'curse')
    .sort((a, b) => (share.get(b.name) ?? 0) - (share.get(a.name) ?? 0) || a.name.localeCompare(b.name)).slice(0, CURSE_FILL_TRIED);
  const taken = [];
  while (free > 0 && list.length && budget.left() > 0) {
    const tries = list.map(g => ({ g, c: add(c, 'Extra curse ' + (taken.length + 1), [g]) })).filter(x => x.c && buttonsOk(x.c)).slice(0, budget.left());
    if (!tries.length) break;
    const res = ctx.batch(file, tries.map(x => x.c), budget);
    const ok = tries.map(x => { const y = res.get?.(x.c); return y && !y.error ? { ...x, y, v: judge(r, y) } : null; }).filter(x => x?.v.ok).sort((a, b) => b.v.gain.total - a.v.gain.total);
    if (!ok.length) break;
    c = ok[0].c; r = ok[0].y; taken.push({ gem: ok[0].g.name, gain: ok[0].v.gain }); free--;
    list = ok.slice(1, 4).map(x => x.g);
  }
  return { changes: c, run: r, taken };
}

// Reservation packages on the finished build (after keystones and uniques): an aura the utility pass left out moves into the
// existing reservation group with Enlighten, or, when that is not enough, onto a tree regrown around the nearest reservation
// efficiency notables. Judged like any utility group against the current build.
export function probeReservePackages({ ctx, file, final, finalChanges, request, gems, budget, candidates = [], reserveTree = null }) {
  const { all, spec, byName, buttonsOk, add, judge } = utilityTools(ctx, gems, request);
  const taken = [], skipped = [];
  let c = finalChanges, r = final;
  // Reservation packages: an untaken aura (refused alone, or squeezed out in the greedy pass) moves into an existing reservation group, which gets Enlighten if it has none.
  const enlighten = all.find(g => g.name === RESERVE_ENABLER && g.is_support);
  const isAuraGroup = g => !g.main && g.gems.length && g.gems.every(x => byName.get(x.name)?.is_support ? x.name === RESERVE_ENABLER : byName.get(x.name)?.types?.includes('HasReservation'));
  const merge = (c, g) => {
    const groups = c.skills.add_groups, at = groups.findIndex(isAuraGroup);
    if (at < 0) return add(c, 'Utility ' + (taken.length + 1), [g, enlighten]);
    const old = groups[at], extra = [g, ...(old.gems.some(x => x.name === RESERVE_ENABLER) ? [] : [enlighten])].map(spec);
    const rest = { ...c, skills: { ...c.skills, add_groups: groups.filter((_, i) => i !== at) } };
    const slot = placeFor(freeSockets(rest), old.gems.length + extra.length);
    return slot ? { ...rest, skills: { ...rest.skills, add_groups: [...rest.skills.add_groups, { ...old, slot, gems: [...old.gems, ...extra] }] } } : null;
  };
  for (let round = 0; round < RESERVE_ROUNDS && enlighten; round++) {
    const blocked = candidates.filter(x => byName.has(x.gem) && !taken.some(t => t.gem === x.gem)).slice(0, RESERVE_CANDIDATES).map(x => ({ g: byName.get(x.gem), share: x.share }));
    const built = blocked.map(p => ({ p, c: merge(c, p.g) })), packs = built.filter(x => x.c && buttonsOk(x.c));
    const why = built.filter(x => !packs.includes(x)).map(x => `${x.p.g.name}: ${x.c ? 'button limit' : 'no free socket'}`);
    if (!packs.length || budget.left() < packs.length) { if (blocked.length) skipped.push(`reservation package: ${why.join('; ') || 'calculation budget'}`); break; }
    const res3 = ctx.batch(file, packs.map(x => x.c), budget);
    const tried = packs.map(x => { const y = res3.get?.(x.c); return y && !y.error ? { ...x, y, v: judge(r, y) } : null; }).filter(Boolean);
    let best = tried.filter(x => x.v.ok).sort((a, b) => b.v.gain.total - a.v.gain.total)[0];
    // Still no room: the same auras on a tree regrown around the nearest reservation efficiency notables.
    if (!best && reserveTree && round === 0) {
      let trees = []; try { trees = reserveTree(c); } catch (e) { skipped.push(`reservation tree: ${String(e.message).slice(0, 80)}`); }
      const tp = blocked.slice(0, RESERVE_TREE_AURAS).flatMap(p => trees.map(tr => ({ p, tr, c: merge(tr.c, p.g) }))).filter(x => x.c && buttonsOk(x.c));
      if (tp.length && budget.left() >= tp.length) {
        const res4 = ctx.batch(file, tp.map(x => x.c), budget);
        const t4 = tp.map(x => { const y = res4.get?.(x.c); return y && !y.error ? { ...x, y, v: judge(r, y) } : null; }).filter(Boolean);
        best = t4.filter(x => x.v.ok).sort((a, b) => b.v.gain.total - a.v.gain.total)[0];
        if (best) best = { ...best, via: best.tr.nodes };
        else tried.push(...t4.map(x => ({ ...x, p: { g: { name: `${x.p.g.name} with ${x.tr.nodes.join(', ')}` } } })));
      }
    }
    if (!best) { skipped.push(`reservation package with ${RESERVE_ENABLER}: ${[...why, ...tried.map(x => `${x.p.g.name}: ${x.v.guard ?? `gain ${x.v.gain.total}%`}`)].join('; ')}`); break; }
    taken.push({ gem: best.p.g.name, name: `${best.p.g.name} + ${RESERVE_ENABLER} (aura group)${best.via ? ` with ${best.via.join(', ')} on the tree` : ''}`, kind: 'reservation', gain: best.v.gain, corpus_share: best.p.share }); c = best.c; r = best.y;
  }
  const total = taken.length ? layerGain(valueOf(r), valueOf(final)) : null;
  return { final: r, finalChanges: c, layers: [layerRecord('reservation', taken.length > 0, total, 'the same build without the aura',
    taken.length ? `added ${taken.map(t => `${t.name} (+${t.gain.total}%)`).join(', ')}` : candidates.length ? 'no left-out aura fits or gains' : 'no aura left out for reservation',
    { decided_by: candidates.length ? 'pob_probe' : 'no_option', taken, skipped: skipped.slice(0, 6), candidates: candidates.slice(0, RESERVE_CANDIDATES).map(x => x.gem) })] };
}
