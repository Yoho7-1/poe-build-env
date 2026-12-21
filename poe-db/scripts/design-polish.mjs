// Polish of the finished prototype (plan revision 6, stage 5). The tree is grown by text axes, which do not see how
// large a bonus is, and supports are first ranked one by one. Here both are corrected by measured value on the real
// gear: PoB rates every reachable notable and every allocated branch in one process (its own Node Power primitive),
// weak branches are exchanged for strong ones, and a full calculation confirms each exchange.
import { valueOf, layerGain, layerRecord, layerBreaksMana, layerBreaksCost, unmetAttrs } from './design-layers.mjs';
import { connectOne } from './tree-graph.mjs';
import { ordinaryJewelTexts } from './design-kit.mjs';
import { variantKeys } from './analysis-engine.mjs';
import { calculationCost } from './calculation-control.mjs';

export const POLISH_RADIUS = 6, MAX_BRANCH = 8;
// Mana is repaired last on the finished build, so an exchange that leaves it unsustained is not refused: it must gain
// clearly more than the repair usually costs. A skill that cannot be paid for at all is refused.
export const MANA_REPAIR_PRICE = 10;
export function exchangeValue(withV, without) {
  const gain = layerGain(withV, without), mana = layerBreaksMana(withV, without), score = gain.total - (mana ? MANA_REPAIR_PRICE : 0);
  return { gain, score, mana, taken: score >= 1 && !layerBreaksCost(withV, without) };
}
const per = x => x.gain / x.points;

// Pure: nodes of `live` not reachable from start.
export function detached(t, start, live) {
  const seen = new Set([start]), queue = [start];
  while (queue.length) for (const o of t.nodes.get(queue.pop())?.links ?? []) if (live.has(o) && !seen.has(o) && t.nodes.get(o)?.type !== 'mastery') { seen.add(o); queue.push(o); }
  return [...live].filter(id => !seen.has(id));
}
// Pure: what leaves the tree with each node: [{nodes, masteries}]. Sockets with jewels, keystones and protected nodes stay.
export function branches(t, start, live, masteries, protect) {
  const out = [], seen = new Set();
  for (const id of live) {
    const left = new Set(live); left.delete(id);
    const nodes = [id, ...detached(t, start, left)].sort((a, b) => a - b), key = nodes.join(',');
    if (nodes.length > MAX_BRANCH || seen.has(key)) continue; seen.add(key);
    if (nodes.some(n => protect.has(n) || !['normal', 'notable'].includes(t.nodes.get(n)?.type))) continue;
    const gone = new Set(nodes), dropped = masteries.filter(m => { const g = t.nodes.get(Number(m.node))?.group; return g != null && ![...live].some(n => !gone.has(n) && t.nodes.get(n)?.group === g && t.nodes.get(n)?.type === 'notable'); });
    out.push({ nodes, masteries: dropped.map(m => Number(m.node)), points: nodes.length + dropped.length });
  }
  return out;
}
// Pure: exchanges in order of gain per point. adds: [{nodes, gain, jewel?}], removes: [{nodes, masteries, points, gain}]
// (gain <= 0 as a rule). Returns growing states; each is a complete tree within the same point total.
export function planExchanges({ t, start, live, adds, removes, spare = 0 }) {
  const states = []; let cur = new Set(live), free = Math.max(0, spare), jewels = [], masteries = [], gone = new Set(), kept = new Set();
  const weak = [...removes].sort((a, b) => b.gain / b.points - a.gain / a.points);
  for (const add of [...adds].sort((a, b) => per(b) - per(a))) {
    const fresh = add.nodes.filter(n => !cur.has(n)), m = add.mastery ?? null, cost = fresh.length + (m ? 1 : 0);
    if (!cost || (m && (masteries.some(x => x.node === m.node || x.effect === m.effect) || !cur.has(add.anchor)))) continue;
    const next = new Set(cur), out = new Set(gone); let room = free, value = add.gain;
    for (const r of weak) {
      if (room >= cost) break;
      const nodes = r.nodes.filter(n => next.has(n)), ms = r.masteries.filter(m => !out.has(m)); if (!nodes.length || nodes.some(n => kept.has(n) || n === add.anchor || add.nodes.includes(n))) continue;
      const loss = r.gain * (nodes.length + ms.length) / r.points; if (value + loss <= 0) break;
      nodes.forEach(n => next.delete(n)); ms.forEach(m => out.add(m)); room += nodes.length + ms.length; value += loss;
    }
    if (room < cost || value <= 0) continue;
    fresh.forEach(n => next.add(n));
    if (detached(t, start, next).length) continue;
    cur = next; gone = out; free = room - cost; add.nodes.forEach(n => kept.add(n)); if (m) { kept.add(add.anchor); masteries = [...masteries, m]; } if (add.jewel) jewels = [...jewels, add.jewel];
    states.push({ nodes: new Set(cur), dropped: [...gone], jewels, masteries, unspent: free });
  }
  return states;
}
const order = (t, start, live) => { const out = [], seen = new Set([start]), queue = [start];
  while (queue.length) for (const o of t.nodes.get(queue.shift())?.links ?? []) if (live.has(o) && !seen.has(o)) { seen.add(o); queue.push(o); out.push(o); } return out; };

export function polishTree({ ctx, file, final, finalChanges, t, row, proto, budget, rounds = 4 }) {
  const alternative = 'the tree grown by text axes', cls = t.classes.find(c => c.name === row.class), start0 = valueOf(final), steps = [];
  let jewelText = null; const tried = new Set(), known = [];
  for (let i = 0; i < rounds && budget.left() > 12; i++) {
    const tree = finalChanges.tree, ids = tree.allocate.map(Number), v0 = valueOf(final);
    const live = new Set(ids.filter(id => t.nodes.has(id) && !t.nodes.get(id).ascendancy && t.nodes.get(id).type !== 'mastery' && id !== cls.start)), rest = ids.filter(id => !live.has(id));
    // A cluster socket is allocated by id and PoB walks the path to it: make that path explicit.
    for (const id of detached(t, cls.start, live)) { live.delete(id); const step = connectOne(t, cls, new Set([cls.start, ...live]), id, null); live.add(id); step?.added.forEach(n => live.add(Number(n))); }
    if (detached(t, cls.start, live).length) { steps.push({ stopped: 'tree uses links outside the plain graph' }); break; }
    const occupied = new Set((finalChanges.jewels ?? []).map(j => Number(j.node))), protect = new Set([...occupied, ...(proto.force ?? []).map(Number)]);
    const parts = branches(t, cls.start, live, tree.masteries ?? [], protect);
    const request = { ...finalChanges, variant_keys: variantKeys, node_power: { max_dist: POLISH_RADIUS, types: ['Notable'] }, variants: parts.map((b, k) => ({ id: 'cut' + k, remove_nodes: [...b.nodes, ...b.masteries].map(node => ({ node })) })) };
    const power = ctx.batch(file, [request], budget).get?.(request); budget.take(calculationCost(request) - 1);
    if (!power || power.error) { steps.push({ stopped: String(power?.error ?? 'no result').slice(0, 160) }); break; }
    const gainOf = v => layerGain(valueOf({ output: v.output ?? {}, minion_output: v.minion_output }), v0).total;
    const adds = Object.entries(power.variants ?? {}).filter(([id, v]) => id.startsWith('add:') && !v.skipped && v.added_nodes?.length).map(([, v]) => ({ nodes: v.added_nodes.map(n => Number(n.id)), points: v.points, gain: gainOf(v), name: v.added_nodes.at(-1).name })).filter(a => a.gain > 0 && a.nodes.every(n => t.nodes.has(n)));
    const removes = parts.map((b, k) => ({ ...b, gain: gainOf(power.variants['cut' + k] ?? {}) }));
    // Jewel sockets: the path plus one rare jewel, measured over budget, then paid for like any other addition.
    const axes = proto.tree.axes, options = jewelText ? [jewelText] : ordinaryJewelTexts(axes, row.family).map(j => j.text);
    const sockets = [...t.nodes.values()].filter(n => n.type === 'jewel_socket' && n.eligibility === 'tree_defined' && !occupied.has(n.id)).map(n => ({ node: n.id, step: connectOne(t, cls, new Set([cls.start, ...live]), n.id, null) })).filter(x => x.step && x.step.added.length <= 4).sort((a, b) => a.step.added.length - b.step.added.length || a.node - b.node).slice(0, 4);
    const trial = (s, text) => ({ ...finalChanges, tree: { ...tree, allow_over_budget: true, allocate: [...order(t, cls.start, live), ...rest, ...s.step.added.filter(n => !live.has(Number(n)))] }, jewels: [...(finalChanges.jewels ?? []), { node: s.node, text }] });
    const measure = list => { const res = ctx.batch(file, list.map(x => x.c), budget.sub(budget.left() - 4)); return list.map(x => { const r = res.get?.(x.c); return r && !r.error ? { ...x, gain: layerGain(valueOf(r), v0).total } : null; }).filter(Boolean); };
    const asAdd = x => ({ nodes: x.s.step.added.map(Number), points: x.s.step.added.length, gain: x.gain, jewel: { node: x.s.node, text: x.text }, name: 'jewel socket' });
    if (sockets.length && options.length) {
      const first = measure(options.map(text => ({ s: sockets[0], text, c: trial(sockets[0], text) }))).sort((a, b) => b.gain - a.gain);
      if (first[0]) { jewelText = first[0].text; const all = [first[0], ...(sockets.length > 1 ? measure(sockets.slice(1).map(s => ({ s, text: jewelText, c: trial(s, jewelText) }))) : [])]; adds.push(...all.filter(x => x.gain > 0).map(asAdd)); }
    }
    // Masteries of notable groups without one: one point each, measured over budget.
    if (ctx.masteryCandidates && budget.left() > 24) {
      const taken = tree.masteries ?? [], list = ctx.masteryCandidates(t, live).filter(m => !taken.some(x => Number(x.node) === Number(m.node) || x.effect === m.effect) && !tried.has(m.node + ':' + m.effect)).slice(0, Math.min(40, Math.floor(budget.left() / 2)));
      list.forEach(m => tried.add(m.node + ':' + m.effect));
      const rows = measure(list.map(m => ({ m, c: { ...finalChanges, tree: { ...tree, allow_over_budget: true, masteries: [...taken, { node: m.node, effect: m.effect }] } } })));
      known.push(...rows.filter(x => x.gain > 0.5).map(x => ({ nodes: [], points: 1, gain: x.gain, name: x.m.name + ': ' + x.m.text, mastery: { node: Number(x.m.node), effect: x.m.effect }, group: t.nodes.get(Number(x.m.node)).group })));
      adds.push(...known.filter(k => !taken.some(x => Number(x.node) === k.mastery.node || x.effect === k.mastery.effect)).map(k => ({ ...k, anchor: [...live].find(id => t.nodes.get(id)?.group === k.group && t.nodes.get(id)?.type === 'notable') })).filter(k => k.anchor != null));
    }
    const spare = power.budget ? power.budget.passive_available - power.budget.passive_used : 0;
    const states = planExchanges({ t, start: cls.start, live, adds, removes, spare });
    if (!states.length) { steps.push({ round: i + 1, adds: adds.length, stopped: 'no exchange gains' }); break; }
    const pick = [...new Set([states.length - 1, Math.floor(states.length * 0.7), Math.floor(states.length * 0.45), Math.floor(states.length * 0.2)])].map(k => states[k]);
    const list = pick.map(s => ({ s, c: { ...finalChanges, tree: { ...tree, allocate: [...order(t, cls.start, s.nodes), ...rest.filter(n => !s.dropped.includes(n))], ...(tree.masteries || s.masteries.length ? { masteries: [...(tree.masteries ?? []).filter(m => !s.dropped.includes(Number(m.node))), ...s.masteries] } : {}) }, ...(s.jewels.length ? { jewels: [...(finalChanges.jewels ?? []), ...s.jewels] } : {}) } }));
    const res = ctx.batch(file, list.map(x => x.c), budget);
    const errors = list.map(x => res.get?.(x.c)?.error).filter(Boolean);
    const rejected = list.map(x => ({ x, r: res.get?.(x.c) })).filter(q => q.r && !q.r.error).map(q => ({ ...layerGain(valueOf(q.r), v0), unmet: unmetAttrs(q.r) }));
    const best = list.map(x => ({ ...x, r: res.get?.(x.c) })).filter(x => x.r && !x.r.error && unmetAttrs(x.r).length <= v0.unmet).map(x => ({ ...x, d: exchangeValue(valueOf(x.r), v0) })).filter(x => x.d.taken).sort((a, b) => b.d.score - a.d.score)[0];
    steps.push({ round: i + 1, adds: adds.length, branches: removes.length, states: states.length, gain: best?.d.gain ?? null, ...(best?.d.mana ? { mana_left_to_repair: true } : {}), jewels: best?.s.jewels.length ?? 0, masteries: best?.s.masteries.length ?? 0, ...(best ? {} : { rejected }), ...(errors.length ? { errors: errors.map(e => String(e).slice(0, 120)) } : {}) });
    if (!best) break;
    final = best.r; finalChanges = best.c;
  }
  const gain = layerGain(valueOf(final), start0), taken = gain.total > 0;
  return { final, finalChanges, layers: [layerRecord('tree_polish', taken, gain, alternative, taken ? `weak branches exchanged for notables and jewels by PoB node power, ${steps.filter(s => s.gain).length} round(s)` : 'no exchange improved the tree', { steps, ...(steps.length ? {} : { decided_by: 'budget' }) })] };
}

// Supports of the complete link: the weakest ones are exchanged for the best measured candidate until nothing gains.
// candidates: gem names in probe order; accept(name, run) vetoes a result.
export function refineLink({ measure=valueOf, batchOf, changes, run, candidates, specOf, budget, accept = () => true, rounds = 4, width = 14, minGain = 1 }) {
  const steps = [], valid = r => r && !r.error && names(r.__c).every(n => (r.applied_supports ?? []).some(a => a.name === n) && accept(n, r));
  const groups = c => c.skills.add_groups, names = c => groups(c)[0].gems.slice(1).map(g => g.name);
  const swap = (c, i, name) => ({ ...c, skills: { ...c.skills, add_groups: [{ ...groups(c)[0], gems: name == null ? groups(c)[0].gems.filter((_, k) => k !== i + 1) : groups(c)[0].gems.map((g, k) => k === i + 1 ? specOf(name) : g) }, ...groups(c).slice(1)] } });
  const go = list => { const res = batchOf(list); return list.map(c => { const r = res.get?.(c); return r ? Object.assign(Object.create(r), { __c: c, raw: r }) : null; }); };
  for (let i = 0; i < rounds; i++) {
    const n = names(changes).length; if (!n || budget.left() < n + 4) break;
    const v0 = measure(run), worth = go(names(changes).map((_, k) => swap(changes, k, null))).map((r, k) => ({ k, gain: r && !r.error ? layerGain(v0, measure(r)).total : Infinity })).sort((a, b) => a.gain - b.gain);
    const pool = candidates.filter(x => !names(changes).includes(x)).slice(0, width);
    let best = null;
    for (const w of worth.slice(0, 2)) {
      const list = pool.map(x => swap(changes, w.k, x));
      for (const r of go(list.slice(0, Math.max(0, budget.left() - 1)))) { if (!valid(r)) continue; const v = measure(r), gain = layerGain(v, v0); if (v.unmet <= v0.unmet && gain.total >= minGain && (!best || gain.total > best.gain.total)) best = { r: r.raw, c: r.__c, gain, out: names(changes)[w.k] }; }
      if (best) break;
    }
    if (!best) break;
    steps.push({ replaced: best.out, by: names(best.c).find(x => !names(changes).includes(x)), gain: best.gain });
    changes = best.c; run = best.r;
  }
  return { changes, run, steps };
}
