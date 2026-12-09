// Rare replacement under budget and legality (SYSTEM-ROADMAP item 3).
// A generator prototype keeps author rares (corpus seeds) whose text can be illegal in 3.30 (legacy base implicit
// ranges such as Amethyst Ring "+(17-23)% to Chaos Resistance", Synthesis or non-spawnable Eldritch implicits) or
// unpriced (no feed prices a finished rare). This module
//   1. legalizes an author rare from pinned 3.30 data: a legacy base implicit is rewritten to the 3.30 range of the
//      same base implicit (the roll position {range:r} is kept); a Synthesis / zero-weight Eldritch implicit is
//      removed. The item is re-appraised; anything still unavailable stays unavailable (never guessed legal);
//   2. proposes replacements per slot: the legalized item, cheaper rare neighbours (drop one affix / one tier down,
//      design-acquisition rareVariants) and uniques of the slot with a dated market reference;
//   3. runs each proposal through the caller's PoB gate (replay validation, resources, defences, main link).
// Price classes are kept apart and never promoted: market_reference (poe.ninja snapshot, not a quote),
// craft_estimated (rare-craft-price, an estimate), unknown (with a reason). Nothing here becomes a quote, confirmed
// budget or certification.
import { rareLegality } from './build-feasibility.mjs';
import { isRareText, rareAcquisition, rareVariants } from './design-acquisition.mjs';
import { generateUniqueCandidates, readBuild } from './analysis-candidates.mjs';
import { componentsFromItem, quoteAny } from './design-variants.mjs';
import { resourceModel, selectedDamage } from './analysis-core.mjs';
import { loadCatalog } from '../experiments/craft-lab/v2/catalog.mjs';
import { broadAxes, itemProposalScore } from './design-search.mjs';

export const SCHEMA = 'poe-rare-replacement/1';
const ELEMENTS = ['Fire', 'Cold', 'Lightning'];
let cat = null;
const catalog = () => (cat ??= loadCatalog());

const NUM = /\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)|-?\d+(?:\.\d+)?/g;
const PREFIX = /^(?:\{[^}]*\})+/;
// Template of one item line: PoB markers ({tags:..}{range:..}{crafted}) removed, numbers and (a-b) ranges -> #.
export const lineTemplate = line => String(line).replace(PREFIX, '').replace(NUM, '#').trim();
const lineList = text => String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
function implicitBlock(lines) {
  const at = lines.findIndex(l => /^Implicits:\s*\d+\s*$/.test(l.trim()));
  return at < 0 ? null : { at, count: Number(/\d+/.exec(lines[at])[0]) };
}
const findLine = (lines, block, template) => {
  for (let k = 1; k <= block.count; k++) if (lineTemplate(lines[block.at + k]) === template) return block.at + k;
  return -1;
};
const fmt = n => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100));

// Pure: rewrite the numbers of one line to the stat ranges of a 3.30 mod (token count must equal stat count).
// "(a-b)" -> "(min-max)" (the {range:r} prefix keeps the roll position); a fixed number is clamped into [min, max].
export function rewriteToRange(line, stats) {
  const prefix = PREFIX.exec(line)?.[0] ?? '', body = line.slice(prefix.length);
  const tokens = [...body.matchAll(NUM)];
  if (tokens.length !== stats.length) return null;
  let k = 0;
  const next = body.replace(NUM, (whole, a) => {
    const { min, max } = stats[k++];
    if (a != null) return min === max ? fmt(min) : `(${fmt(min)}-${fmt(max)})`;
    const v = Number(whole);
    return fmt(Math.min(Math.max(v, Math.min(min, max)), Math.max(min, max)));
  });
  return prefix + next;
}

// One rare text -> 3.30-legal text where the pinned data allows it.
// Returns { status: unchanged | legalized | not_legalizable | not_rare, text, edits, unresolved, before, after }.
export function legalizeItemText(text, { slot = null, legalityOf = defaultLegality } = {}) {
  if (!isRareText(text)) return { status: 'not_rare', text, edits: [], unresolved: [], before: null, after: null };
  const before = legalityOf(text, slot);
  if (before?.status !== 'unavailable_in_league') return { status: 'unchanged', text, edits: [], unresolved: [], before, after: before };
  const lines = lineList(text), block = implicitBlock(lines), edits = [], unresolved = [], drop = new Set();
  for (const reason of before.unavailable ?? []) {
    const [kind, ...rest] = reason.split(':');
    const mod = catalog().mods.get(rest[0]);
    const template = mod?.text && !mod.text.includes('\n') ? lineTemplate(mod.text) : null;
    const at = block && template ? findLine(lines, block, template) : -1;
    if (kind === 'legacy_base_implicit_range' && at >= 0) {
      const next = rewriteToRange(lines[at], mod.stats ?? []);
      if (next == null) { unresolved.push(reason); continue; }
      edits.push({ op: 'implicit_to_3_30_range', mod: mod.id, from: lines[at], to: next, source: 'pinned RePoE 3.30.0.4 base implicit' });
      lines[at] = next;
    } else if ((kind === 'synthesis_implicit' || kind === 'eldritch_implicit_not_spawnable') && at >= 0) {
      edits.push({ op: 'drop_unavailable_implicit', mod: mod.id, from: lines[at], to: null, source: kind });
      drop.add(at);
    } else if (kind === 'legacy_explicit_range') {
      // Wave 4 (O): an explicit line of an older patch range is rewritten to a 3.30 tier of the same affix group.
      const hit = explicitTierRewrite(lines, block, rest[0], itemLevelOf(text));
      if (!hit) { unresolved.push(reason); continue; }
      edits.push({ op: 'explicit_to_3_30_tier', mod: hit.mod.id, group: rest[0], from: lines[hit.at], to: hit.text, source: 'pinned RePoE 3.30.0.4 affix tier (not above the author values where a tier allows it)' });
      lines[hit.at] = hit.text;
    } else unresolved.push(reason);
  }
  if (!edits.length) return { status: 'not_legalizable', text, edits, unresolved, before, after: before };
  if (drop.size) lines[block.at] = `Implicits: ${block.count - drop.size}`;
  const next = lines.filter((_, k) => !drop.has(k)).join('\n');
  const after = legalityOf(next, slot);
  return { status: after?.status === 'unavailable_in_league' ? 'not_legalizable' : 'legalized', text: next, edits, unresolved, before, after };
}
function defaultLegality(text, slot) { return rareLegality(text, rareAcquisition(text, { slot })); }

// ---------- explicit lines of an older patch (wave 4, O) ----------
const itemLevelOf = text => Number(/^Item Level:\s*(\d+)/m.exec(text ?? '')?.[1] ?? 100);
let groupIndex = null;
// Affix mods of one mod group (prefix/suffix, single-line text), from the pinned catalog.
function groupMods(group) {
  if (!groupIndex) {
    groupIndex = new Map();
    for (const m of catalog().mods.values()) {
      if (!['prefix', 'suffix'].includes(m.generation_type) || !m.text || m.text.includes('\n')) continue;
      for (const g of m.groups ?? []) { if (!groupIndex.has(g)) groupIndex.set(g, []); groupIndex.get(g).push(m); }
    }
  }
  return groupIndex.get(group) ?? [];
}
// Numbers of one line: "(a-b)" -> midpoint, a fixed number -> itself.
const lineValues = line => [...String(line).replace(PREFIX, '').matchAll(NUM)].map(m => (m[1] != null ? (Number(m[1]) + Number(m[2])) / 2 : Number(m[0])));
// Explicit line indexes (after the implicit block; header lines before it are never mods).
const META = /^[A-Za-z][A-Za-z ]*:\s/;
function explicitIndexes(lines, block) {
  const out = [];
  for (let k = block ? block.at + 1 + block.count : 3; k < lines.length; k++) if (lines[k].trim() && !META.test(lines[k])) out.push(k);
  return out;
}
// Pure: the explicit line of `group` and its rewrite to a 3.30 tier of that group: same line template, tier required
// level <= ilvl. Preference: the strongest tier whose rewritten values are all <= the author's (legalization never
// adds strength); otherwise the nearest tier. Returns { at, text, mod, values: {from, to} } or null.
export function explicitTierRewrite(lines, block, group, ilvl = 100) {
  const mods = groupMods(group);
  if (!mods.length) return null;
  for (const at of explicitIndexes(lines, block)) {
    const tpl = lineTemplate(lines[at]), tiers = mods.filter(m => lineTemplate(m.text) === tpl && (m.required_level ?? 0) <= ilvl);
    if (!tiers.length) continue;
    const from = lineValues(lines[at]);
    const rows = tiers.map(m => { const text = rewriteToRange(lines[at], m.stats ?? []); if (text == null) return null; const to = lineValues(text);
      return { m, text, to, below: to.every((v, k) => v <= from[k] + 1e-9), sum: to.reduce((a, b) => a + b, 0), dist: to.reduce((a, v, k) => a + Math.abs(v - from[k]) / Math.max(1, Math.abs(from[k])), 0) }; }).filter(Boolean);
    if (!rows.length) continue;
    const below = rows.filter(r => r.below).sort((a, b) => b.sum - a.sum || a.m.id.localeCompare(b.m.id));
    const pick = below[0] ?? rows.sort((a, b) => a.dist - b.dist || a.sum - b.sum || a.m.id.localeCompare(b.m.id))[0];
    if (pick.text === lines[at]) continue;
    return { at, text: pick.text, mod: pick.m, values: { from, to: pick.to } };
  }
  return null;
}
// Pure: the item without its unavailable explicit lines (legacy explicit ranges a tier rewrite could not fix).
// A weaker but possibly legal fallback; the caller re-appraises it. Returns { text, dropped } or null.
export function dropUnavailableExplicits(text, unavailable = []) {
  const lines = lineList(text), block = implicitBlock(lines), drop = [];
  for (const reason of unavailable) {
    const [kind, group] = reason.split(':');
    if (kind !== 'legacy_explicit_range') continue;
    const tpls = new Set(groupMods(group).map(m => lineTemplate(m.text)));
    const at = explicitIndexes(lines, block).find(k => tpls.has(lineTemplate(lines[k])) && !drop.includes(k));
    if (at != null) drop.push(at);
  }
  if (!drop.length) return null;
  return { text: lines.filter((_, k) => !drop.includes(k)).join('\n'), dropped: drop.map(k => lines[k]) };
}

// Legality of every rare slot of a build: [{slot, status, reasons, unavailable}].
export function rareSlotLegality(build, { legalityOf = defaultLegality } = {}) {
  return [...(build.slots ?? [])].filter(([, text]) => isRareText(text)).map(([slot, text]) => {
    const l = legalityOf(text, slot);
    return { slot, text, status: l?.status ?? 'unknown', reasons: l?.reasons ?? ['legality_unavailable'], unavailable: l?.unavailable ?? [] };
  });
}

// Every rare of a build legalized where possible (no PoB call): replace_items for the legalized slots plus a
// per-slot record. Slots that stay unavailable are listed for PoB-gated replacement.
export function legalizeBuildItems(build, { legalityOf = defaultLegality } = {}) {
  const replace_items = [], slots = [];
  for (const row of rareSlotLegality(build, { legalityOf })) {
    if (row.status !== 'unavailable_in_league') continue;
    const l = legalizeItemText(row.text, { slot: row.slot, legalityOf });
    if (l.status === 'legalized') replace_items.push({ slot: row.slot, text: l.text });
    slots.push({ slot: row.slot, status: l.status, before: row.unavailable, edits: l.edits, unresolved: l.unresolved, after: l.after?.status ?? null });
  }
  return { replace_items, slots, unavailable_left: slots.filter(s => s.status !== 'legalized').map(s => s.slot) };
}

// Items kept only by inactive item sets of a delivered XML (the author's other gear sets) are never calculated, but
// they are delivered. A legacy base implicit range is rewritten in place (line-exact; ModRange ids stay aligned);
// anything else unavailable (a line drop would shift ModRange ids, or not legalizable) is removed from those sets and
// its Item element deleted. Returns { xml, changed, rows }.
const xmlEscape = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function legalizeInactiveItemSets(xml, { decode, legalityOf = defaultLegality } = {}) {
  const { root } = decode(xml), asList = v => (v == null ? [] : Array.isArray(v) ? v : [v]);
  const sets = asList(root.Items?.ItemSet), activeId = String(root.Items?.activeItemSet ?? sets[0]?.id ?? '1');
  const active = new Set(), inactiveRefs = new Map();
  for (const s of sets) for (const slot of asList(s.Slot)) {
    const id = String(slot.itemId ?? '0'); if (id === '0') continue;
    if (String(s.id) === activeId) active.add(id); else { if (!inactiveRefs.has(id)) inactiveRefs.set(id, []); inactiveRefs.get(id).push({ set: String(s.id), slot: slot.name }); }
  }
  for (const spec of asList(root.Tree?.Spec)) for (const j of asList(spec.Socket)) active.add(String(j.itemId));
  const texts = new Map(asList(root.Items?.Item).map(i => [String(i.id), typeof i === 'string' ? i : (i.text ?? '')]));
  // Orphans (no set, no jewel socket; e.g. the author item an active-set replacement superseded) are delivered too.
  for (const id of texts.keys()) if (!active.has(id) && !inactiveRefs.has(id)) inactiveRefs.set(id, []);
  let out = xml; const rows = [];
  for (const [id, refs] of inactiveRefs) {
    if (active.has(id) || !isRareText(texts.get(id))) continue;
    const slot = refs[0]?.slot.replace(/ Swap$/, '') ?? null, text = texts.get(id);
    const l = legalizeItemText(text, { slot, legalityOf });
    // A rare that cannot exist (legality fail: affix group conflict, too many prefixes...) is removed; unknown stays.
    const failed = l.status === 'unchanged' && l.before?.status === 'fail';
    if (l.status === 'unchanged' && !failed) continue;
    const block = new RegExp(`<Item id="${id}"[^>]*>[\\s\\S]*?</Item>`), m = block.exec(out);
    if (!m) { rows.push({ id, sets: refs, status: 'item_block_not_found' }); continue; }
    const inPlace = l.status === 'legalized' && l.edits.every(e => ['implicit_to_3_30_range', 'explicit_to_3_30_tier'].includes(e.op));
    if (inPlace) {
      let b = m[0], ok = true;
      for (const e of l.edits) { const from = xmlEscape(e.from), to = xmlEscape(e.to), at = b.split('\n').findIndex(x => x.trim() === from.trim()); if (at < 0) { ok = false; break; } const ls = b.split('\n'); ls[at] = ls[at].replace(from.trim(), to.trim()); b = ls.join('\n'); }
      if (ok) { out = out.replace(m[0], b); rows.push({ id, sets: refs, status: 'legalized_in_place', edits: l.edits.map(e => ({ op: e.op, mod: e.mod, from: e.from, to: e.to })) }); continue; }
    }
    // Remove from every inactive set, then the element itself (it is referenced by no active slot or jewel socket).
    for (const r of new Set(refs.map(x => x.set))) out = out.replace(new RegExp(`(<ItemSet id="${r}"[^>]*>[\\s\\S]*?</ItemSet>)`), setBlock => setBlock.replace(new RegExp(`itemId="${id}"`, 'g'), 'itemId="0"'));
    out = out.replace(new RegExp(`[ \\t]*<Item id="${id}"[^>]*>[\\s\\S]*?</Item>[ \\t]*\\r?\\n?`), '');
    rows.push({ id, sets: refs, status: 'removed', reason: failed ? 'legality_fail' : l.status === 'legalized' ? 'legalization_drops_a_line' : 'not_legalizable', ...(failed ? { reasons: l.before?.reasons ?? [] } : {}), unavailable: l.before?.unavailable ?? [], unresolved: l.unresolved });
  }
  return { xml: out, changed: out !== xml, rows };
}

// Pure: legality summary of a calculated state (design-state feasibility items) for the generator result.
export function generatorItemLegality(state) {
  const items = (state?.validation?.feasibility?.items ?? []).filter(i => i.legality_status);
  const row = i => ({ slot: i.slot, reasons: i.legality?.reasons ?? i.reasons ?? [] });
  return { schema: 'poe-generator-item-legality/1', counts: count(items.map(i => i.legality_status)),
    unavailable: items.filter(i => i.legality_status === 'unavailable_in_league').map(row), unknown: items.filter(i => i.legality_status === 'unknown').map(row),
    // Wave 4 (O): legality fail (a rare that cannot exist) and every structurally failing item, so a seed repair can
    // tell whether item_structural_failure is only legality fails of known slots.
    failed: items.filter(i => i.legality_status === 'fail').map(row),
    structural: (state?.validation?.feasibility?.items ?? []).filter(i => i.status === 'fail' && i.legality_status !== 'unavailable_in_league').map(i => ({ slot: i.slot, legality_status: i.legality_status ?? null })),
    ...(state?.validation?.feasibility ? {} : { status: 'unknown', reason: 'feasibility_unavailable' }) };
}

// Copies the author's physical sockets into a replacement (gems stay in their slot); a missing line is added
// right after the base header. The PoB socket warnings and feasibility check judge the result.
export function withSockets(text, sockets) {
  if (!sockets) return text;
  const lines = lineList(text), at = lines.findIndex(l => /^Sockets:/.test(l));
  if (at >= 0) { lines[at] = `Sockets: ${sockets}`; return lines.join('\n'); }
  const impl = lines.findIndex(l => /^(Implicits:|LevelReq:|Item Level:)/.test(l));
  lines.splice(impl >= 0 ? impl : Math.min(3, lines.length), 0, `Sockets: ${sockets}`);
  return lines.join('\n');
}
const socketsOf = text => /^Sockets:\s*(.+)$/m.exec(text ?? '')?.[1]?.trim() ?? null;

// Price record of a replacement. market_reference: dated snapshot value, never a quote of the delivered item.
export function marketPrice(slot, text, ctx) {
  const c = componentsFromItem(slot, text)[0];
  if (!c || c.kind !== 'unique') return { price_class: 'unknown', chaos: null, reason: 'not_a_unique_component', quote: false };
  const q = quoteAny(c, ctx);
  if (q.cost_class === 'unknown' || !Number.isFinite(q.chaos)) return { price_class: 'unknown', chaos: null, reason: q.warnings?.[0]?.code ?? q.method ?? 'no_price', quote: false };
  return { price_class: 'market_reference', chaos: q.chaos, chaos_range: q.chaos_range ?? null, snapshot_cost_class: q.cost_class, source: q.source ?? null, date: q.date ?? null,
    method: q.method ?? null, quote: false, note: 'poe.ninja snapshot reference for the unique name/variant; delivered rolls, links and corruption not priced; not a quote' };
}
// Rare price: craft_estimated only through the injected rare-craft-price function, else unknown with a reason.
export function rarePrice(text, slot, craftPrice) {
  const acq = rareAcquisition(text, { slot });
  if (!craftPrice) return { price_class: 'unknown', chaos: null, reason: 'rare_not_in_feed_craft_pricing_not_requested', quote: false };
  let p; try { p = craftPrice(acq); } catch (e) { return { price_class: 'unknown', chaos: null, reason: 'craft_price_error:' + String(e.message).slice(0, 80), quote: false }; }
  if (p?.cost_class !== 'craft_estimated') return { price_class: 'unknown', chaos: null, reason: p?.reason ?? p?.status ?? 'craft_estimate_unknown', quote: false };
  return { price_class: 'craft_estimated', chaos: p.total?.high ?? null, chaos_range: p.total ? [p.total.low, p.total.high] : null, basis: 'p90 spend per success + base (rare-craft-price)', complete: p.total?.complete ?? null, lower_bound_only_for: p.total?.lower_bound_only_for ?? [], route: p.best_route ?? null, quote: false,
    note: 'craft-backed estimate (rare-craft-price); never a quote or confirmed budget' };
}

// A rare on a base that 3.30 does not drop (base_not_released: unique_only / legacy) keeps its explicit lines on a
// released base of the same item class; the implicit block becomes the new base's own implicits (PoB range default).
// Each text is re-appraised: a swap that leaves the item unavailable or failing is omitted, unknown stays unknown.
// Bases of the class are tried from the highest drop level (endgame bases first); trade-legacy duplicates are skipped.
export function baseSwapCandidates(text, { slot = null, limit = 2, legalityOf = defaultLegality } = {}) {
  const lines = lineList(text), omitted = [];
  if (!/^Rarity:\s*RARE/i.test(lines[0] ?? '')) return { candidates: [], omitted: [{ pool: 'base_swap', reason: 'not_rare' }] };
  const from = lines[2]?.trim(), all = [...catalog().allBases.values()], old = all.find(b => b.name === from);
  if (!old) return { candidates: [], omitted: [{ pool: 'base_swap', reason: 'unknown_base' }] };
  if (old.release_state === 'released') return { candidates: [], omitted: [{ pool: 'base_swap', reason: 'base_released' }] };
  const block = implicitBlock(lines);
  if (!block) return { candidates: [], omitted: [{ pool: 'base_swap', reason: 'no_implicit_block' }] };
  const ilvl = Number(/^Item Level:\s*(\d+)/m.exec(text)?.[1] ?? 100);
  const names = new Map(); for (const b of all.filter(b => b.release_state === 'released')) names.set(b.name, (names.get(b.name) ?? 0) + 1);
  const pool = all.filter(b => b.item_class === old.item_class && b.domain === old.domain && b.release_state === 'released' && (b.drop_level ?? 0) <= ilvl
    && !(names.get(b.name) > 1 && (b.tags ?? []).includes('trade_market_legacy_item'))).sort((a, b) => (b.drop_level ?? 0) - (a.drop_level ?? 0) || a.name.localeCompare(b.name));
  const out = [], dropped = lines.slice(block.at + 1, block.at + 1 + block.count);
  for (const base of pool) {
    if (out.length >= limit) { omitted.push({ pool: 'base_swap', id: base.id, reason: 'base_swap_limit' }); continue; }
    const added = (base.implicits ?? []).map(id => catalog().mods.get(id)?.text).filter(Boolean).flatMap(t => t.split('\n'));
    if (added.length !== (base.implicits ?? []).length) { omitted.push({ pool: 'base_swap', id: base.id, reason: 'implicit_text_unknown' }); continue; }
    const next = [...lines.slice(0, 2), base.name, ...lines.slice(3, block.at), `Implicits: ${added.length}`, ...added, ...lines.slice(block.at + 1 + block.count)].join('\n');
    const l = legalityOf(next, slot);
    if (l?.status === 'unavailable_in_league' || l?.status === 'fail') { omitted.push({ pool: 'base_swap', id: base.id, reason: 'base_swap_' + l.status }); continue; }
    out.push({ id: `base-${key(base.name)}`, slot, source: 'released_base_swap', text: next, legality: l?.status ?? 'unknown',
      edits: [{ op: 'base_swap', from, to: base.name, base_id: base.id, dropped_implicits: dropped, added_implicits: added, source: 'pinned RePoE 3.30.0.4 base' }] });
  }
  return { candidates: out, omitted };
}

// Pure: candidate list for one slot. Order = preference: the legalized author item, cheaper rare neighbours
// (drop one affix, one tier down), released-base swaps of a rare on an unreleased base, then priced uniques
// (cheapest first within the budget).
// Unique preselection (heuristic; PoB decides): axis value of its lines (design-search itemProposalScore) plus one
// point per line template it shares with the replaced author item (keeps the slot's role, e.g. life + resists).
export function uniqueScore(candidate, authorText, axes = broadAxes, family = null) {
  const own = new Set(lineList(authorText).map(lineTemplate).filter(t => /#/.test(t)));
  const shared = new Set(lineList(candidate.changes.replace_items[0].text).map(lineTemplate).filter(t => own.has(t))).size;
  return itemProposalScore(candidate, axes, family) + shared;
}
export function slotCandidates({ file, slot, text, legal = null, ctx = null, budgetChaos = null, neighbourLimit = 2, uniqueLimit = 2, baseSwapLimit = 2, dropLimit = 1, craftPrice = null, uniquesOf = generateUniqueCandidates, legalityOf = defaultLegality, axes = broadAxes, family = null, marketPriceOf = marketPrice }) {
  const out = [], omitted = [], sockets = socketsOf(text);
  const start = legal?.status === 'legalized' ? legal.text : text;
  if (legal?.status === 'legalized') out.push({ id: `legalize-${key(slot)}`, slot, source: 'author_item_legalized', edits: legal.edits, text: legal.text, legality: legal.after?.status ?? 'unknown', price: rarePrice(legal.text, slot, craftPrice) });
  // Wave 4 (O): an explicit line of an older patch range that no tier rewrite fixed is dropped (weaker, re-appraised).
  else if (legal?.status === 'not_legalizable' && dropLimit > 0) {
    const d = dropUnavailableExplicits(text, legal.unresolved ?? []);
    const l = d && legalityOf(d.text, slot);
    if (!d) omitted.push({ pool: 'explicit_line_drop', reason: 'no_droppable_line' });
    else if (l?.status === 'unavailable_in_league' || l?.status === 'fail') omitted.push({ pool: 'explicit_line_drop', reason: 'drop_' + l.status });
    else out.push({ id: `dropline-${key(slot)}`, slot, source: 'explicit_line_drop', edits: d.dropped.map(from => ({ op: 'drop_unavailable_explicit', from, to: null })), text: d.text, legality: l?.status ?? 'unknown', price: rarePrice(d.text, slot, craftPrice) });
  }
  if (isRareText(start)) {
    const v = rareVariants({ text: start, slot, limit: 12, bench: 0 });
    const cheaper = v.variants.filter(x => ['drop', 'lower'].includes(x.operation?.op));
    for (const x of cheaper) {
      if (out.filter(c => c.source === 'rare_neighbour').length >= neighbourLimit) { omitted.push({ id: x.id, reason: 'neighbour_limit' }); continue; }
      const t = x.changes.replace_items[0].text, l = legalityOf(t, slot);
      if (l?.status === 'unavailable_in_league' || l?.status === 'fail') { omitted.push({ id: x.id, reason: 'neighbour_' + l.status }); continue; }
      out.push({ id: x.id, slot, source: 'rare_neighbour', operation: x.operation, text: t, legality: l?.status ?? 'unknown', price: rarePrice(t, slot, craftPrice) });
    }
    if (v.coverage?.skipped) omitted.push({ pool: 'rare_neighbours', reason: v.coverage.skipped });
  }
  if (baseSwapLimit > 0 && (legal?.unresolved ?? []).some(r => r.startsWith('base_not_released:'))) {
    const s = baseSwapCandidates(text, { slot, limit: baseSwapLimit, legalityOf });
    for (const c of s.candidates) out.push({ ...c, price: rarePrice(c.text, slot, craftPrice) });
    omitted.push(...s.omitted.filter(o => o.reason !== 'base_swap_limit'));
  }
  let pool = { candidates: [] };
  try { pool = uniquesOf({ file, slot }); } catch (e) { omitted.push({ pool: 'uniques', reason: String(e.message).slice(0, 120) }); }
  const priced = pool.candidates.map(c => ({ c, text: withSockets(c.changes.replace_items[0].text, sockets) }))
    .map(x => ({ ...x, price: marketPriceOf(slot, x.text, ctx) }))
    .filter(x => { if (x.price.price_class !== 'market_reference') return false; if (budgetChaos != null && x.price.chaos > budgetChaos) { omitted.push({ id: x.c.id, reason: 'over_budget' }); return false; } return true; })
    .map(x => ({ ...x, score: uniqueScore(x.c, text, axes, family) }))
    .sort((a, b) => b.score - a.score || a.price.chaos - b.price.chaos || a.c.id.localeCompare(b.c.id));
  const unpriced = pool.candidates.length - priced.length;
  if (unpriced > 0) omitted.push({ pool: 'uniques', reason: 'no_market_reference_or_over_budget', count: unpriced });
  for (const x of priced.slice(0, uniqueLimit)) out.push({ id: x.c.id, slot, source: 'unique_market', name: x.c.generated?.name ?? null, text: x.text, legality: 'not_applicable_unique', price: x.price, proposal_score: Math.round(x.score * 100) / 100 });
  if (priced.length > uniqueLimit) omitted.push({ pool: 'uniques', reason: 'unique_limit', count: priced.length - uniqueLimit });
  return { candidates: out, omitted };
}
const key = slot => String(slot).replace(/[^A-Za-z0-9]+/g, '');

// Pure: the replay/resource/defence/main-link gate of one PoB-evaluated proposal against the baseline run.
// Validation failures the baseline already had (other than item legality) are reported as preexisting, not new.
export function gateVerdict({ run, state, baseline, baselineFailures = [], request = {} }) {
  const reasons = [], preexisting = [], old = new Set(baselineFailures.filter(f => f !== 'item_unavailable_in_league'));
  if (!run || run.error) return { passed: false, reasons: ['pob_error'], preexisting };
  if (state && state.validation?.valid === false) for (const f of new Set(state.validation.failures)) (old.has(f) ? preexisting : reasons).push('validation:' + f);
  if (state?.checks?.resources?.status === 'fail') reasons.push('resources_fail');
  const m = resourceModel(run.output ?? {});
  for (const k of ['mana', 'life', 'es']) if (m[k]?.cost_per_s > 0 && m[k].net < 0) reasons.push('resource_deficit:' + k);
  if (!(selectedDamage(run).value > 0)) reasons.push('no_damage');
  if (baseline?.main_skill?.id && run.main_skill?.id !== baseline.main_skill.id) reasons.push('main_skill_changed');
  const applied = new Set((run.applied_supports ?? []).map(s => s.id ?? s.name));
  const lost = (baseline?.applied_supports ?? []).map(s => s.id ?? s.name).filter(id => !applied.has(id));
  if (lost.length) reasons.push('main_link_lost:' + lost.join(','));
  const o = run.output ?? {}, b = baseline?.output ?? {};
  for (const e of ELEMENTS) { const before = b[e + 'Resist'], now = o[e + 'Resist']; if (Number.isFinite(before) && Number.isFinite(now) && now < Math.min(75, before)) reasons.push(`resist_below_baseline_cap:${e}:${now}<${Math.min(75, before)}`); }
  const min = request?.minimum_requirements ?? {};
  if (Number.isFinite(min.life) && !(o.Life >= min.life)) reasons.push('below_minimum:life');
  const weakest = Math.min(...['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'].map(k => o[k + 'MaximumHitTaken'] ?? -Infinity));
  if (Number.isFinite(min.weakest_max_hit) && !(weakest >= min.weakest_max_hit)) reasons.push('below_minimum:weakest_max_hit');
  return { passed: reasons.length === 0, reasons, preexisting };
}

// The gate judges validity, resources, defence caps and the main link; damage/EHP changes are trade-offs, reported
// as percentages against the baseline and never hidden (a passing unique can cost a large share of damage).
export function deltaOf(m, b) {
  const pct = (x, y) => (Number.isFinite(x) && Number.isFinite(y) && y !== 0 ? Math.round((x / y - 1) * 1000) / 10 : null);
  return { damage_pct: pct(m?.damage, b?.damage), ehp_pct: pct(m?.ehp, b?.ehp), life: Number.isFinite(m?.life) && Number.isFinite(b?.life) ? m.life - b.life : null,
    chaos_resist_total: Number.isFinite(m?.chaos_resist_total) && Number.isFinite(b?.chaos_resist_total) ? m.chaos_resist_total - b.chaos_resist_total : null };
}
const metricsOf = run => {
  const o = run?.output ?? {};
  return { damage: selectedDamage(run ?? {}).value ?? null, life: o.Life ?? null, ehp: o.TotalEHP ?? null, chaos_resist: o.ChaosResist ?? null, chaos_resist_total: o.ChaosResistTotal ?? null,
    weakest_max_hit: Number.isFinite(o.PhysicalMaximumHitTaken) ? Math.min(...['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'].map(k => o[k + 'MaximumHitTaken'] ?? Infinity)) : null };
};

// Proposals for one build. evaluate(changes) -> { run, state } (one PoB calculation, counted against maxCalcs).
// Unavailable rares are always targets and their first passing proposal is applied (cumulatively, so later slots
// are measured on the legal build). With a request budget, rares without a price (every finished rare) are budget
// targets: priced proposals are measured singly on top of the applied set and reported; they are applied only with
// applyBudget (a selection decision that belongs to the caller).
export function proposeRareReplacements({ file, build: given = null, request = {}, ctx = null, baseline, baselineFailures = [], evaluate, maxCalcs = 6, applyBudget = false, neighbourLimit = 2, uniqueLimit = 2, craftPrice = null, uniquesOf = generateUniqueCandidates, legalityOf = defaultLegality, axes = broadAxes, family = null, marketPriceOf = marketPrice, unknownTargets = false, unknownCalcs = 2, maxLoss = TIE_BREAK_DEFAULTS.threshold }) {
  const build = given ?? readBuild(file), rows = rareSlotLegality(build, { legalityOf });
  const budgetChaos = Number.isFinite(request?.budget?.amount) && /^chaos$/i.test(request.budget.currency ?? 'chaos') ? request.budget.amount : null;
  const budgetMode = Number.isFinite(request?.budget?.amount);
  const targets = [...rows.filter(r => r.status === 'unavailable_in_league').map(r => ({ ...r, reason: 'unavailable_in_league' })),
    ...(budgetMode ? rows.filter(r => r.status !== 'unavailable_in_league').sort((a, b) => (a.status === 'unknown' ? 0 : 1) - (b.status === 'unknown' ? 0 : 1)).map(r => ({ ...r, reason: 'unpriced_rare_under_budget' })) : []),
    // Wave 4 (O): rares of unknown legality in the delivered prototype (not a budget run): replaced only by a legal (pass)
    // or unique proposal that passes the gate and costs at most maxLoss of damage and EHP.
    ...(!budgetMode && unknownTargets ? rows.filter(r => r.status === 'unknown').map(r => ({ ...r, reason: 'unknown_legality' })) : [])];
  let unknownUsed = 0;
  let used = 0, lastApplied = null; const applied = new Map(), selectedUniques = new Map(), slots = [], base = metricsOf(baseline);
  const changesWith = extra => ({ replace_items: [...new Map([...applied, ...extra.map(x => [x.slot, x])]).values()].map(x => ({ slot: x.slot, text: x.text })) });
  const plans = targets.map(t => {
    const legal = t.reason === 'unavailable_in_league' ? legalizeItemText(t.text, { slot: t.slot, legalityOf }) : null;
    const { candidates, omitted } = slotCandidates({ file, slot: t.slot, text: t.text, legal, ctx, budgetChaos, neighbourLimit, uniqueLimit, craftPrice, uniquesOf, legalityOf, axes, family, marketPriceOf });
    const row = { slot: t.slot, target: t.reason, before: { legality: t.status, reasons: t.reasons, price_class: 'unknown', price_reason: 'rare_not_in_feed' }, legalize: legal ? { status: legal.status, edits: legal.edits, unresolved: legal.unresolved } : null, candidates: [], selected: null, omitted };
    const recs = candidates.map(c => { const rec = { id: c.id, source: c.source, operation: c.operation ?? null, name: c.name ?? null, legality: c.legality, price: c.price, edits: c.edits ?? null, proposal_score: c.proposal_score ?? null, evaluated: false, gate: null }; row.candidates.push(rec); return { c, rec }; });
    // Budget targets: only proposals that carry a price help the budget; unknown-priced neighbours are listed, not run.
    const runnable = t.reason === 'unknown_legality'
      ? recs.filter(({ c, rec }) => { if (!['pass', 'not_applicable_unique'].includes(c.legality)) { rec.skipped = 'legality_not_pass'; return false; } return true; })
        .sort((a, b) => Number(proposalConfirmed(b.c.price)) - Number(proposalConfirmed(a.c.price)))
      : recs.filter(({ c, rec }) => { if (t.reason !== 'unavailable_in_league' && c.price.price_class === 'unknown') { rec.skipped = 'price_unknown'; return false; } return true; });
    slots.push(row);
    return { t, row, runnable };
  });
  const tryOne = (plan, { c, rec }) => {
    // Two slots never get the same unique applied (unique-limited items and double counting are not modelled here).
    if (c.name && [...applied.values()].some(a => a.name === c.name)) { rec.skipped = 'unique_already_applied'; return; }
    // A unique already selected for another slot is not measured again: one item cannot fill two slots of the kit.
    if (c.name && selectedUniques.has(c.name) && selectedUniques.get(c.name) !== c.slot) { rec.skipped = 'unique_already_selected:' + selectedUniques.get(c.name); return; }
    if (used >= maxCalcs) { rec.skipped = 'omitted_budget'; return; }
    if (plan.t.reason === 'unknown_legality' && unknownUsed >= unknownCalcs) { rec.skipped = 'omitted_unknown_budget'; return; }
    if (plan.t.reason === 'unknown_legality') unknownUsed++;
    let res; try { res = evaluate(changesWith([{ slot: c.slot, text: c.text }])); } catch (e) { res = { run: { error: String(e.message).slice(0, 200) } }; }
    used++;
    rec.evaluated = true; rec.calculation_id = res.run?.calculation_id ?? null; rec.metrics = metricsOf(res.run); rec.delta = deltaOf(rec.metrics, base);
    rec.gate = gateVerdict({ run: res.run, state: res.state, baseline, baselineFailures, request });
    // A legality failure counts against this proposal only when it is this slot (or an applied one) that stays unavailable.
    rec.gate.reasons = rec.gate.reasons.filter(r => r !== 'validation:item_unavailable_in_league' || stillUnavailable(res.state, applied, c.slot));
    rec.gate.passed = rec.gate.reasons.length === 0;
    // Wave 4 (O): an unknown-legality slot is replaced only within the strength threshold (the cost stays visible).
    if (rec.gate.passed && plan.t.reason === 'unknown_legality') {
      const loss = [rec.delta.damage_pct, rec.delta.ehp_pct];
      if (loss.some(v => v == null || v < -100 * maxLoss)) { rec.over_threshold = { max_loss_pct: -100 * maxLoss, damage_pct: rec.delta.damage_pct, ehp_pct: rec.delta.ehp_pct }; return; }
    }
    if (rec.gate.passed && !plan.row.selected) {
      plan.row.selected = c.id; if (c.name) selectedUniques.set(c.name, c.slot);
      plan.row.strength_cost = { damage_pct: rec.delta?.damage_pct ?? null, ehp_pct: rec.delta?.ehp_pct ?? null, price_confirmed: proposalConfirmed(c.price) };
      if (plan.t.reason === 'unavailable_in_league' || plan.t.reason === 'unknown_legality' || applyBudget) { applied.set(c.slot, { slot: c.slot, text: c.text, id: c.id, name: c.name ?? null }); lastApplied = { run: res.run, artifact: res.artifact ?? null }; }
    }
  };
  // Phase 1: unavailable slots in order, first passing proposal applied.
  for (const plan of plans.filter(p => p.t.reason === 'unavailable_in_league'))
    for (const x of plan.runnable) { if (plan.row.selected) { x.rec.skipped = 'slot_already_replaced'; continue; } tryOne(plan, x); }
  // Phase 1b (wave 4, O): unknown-legality slots, first proposal within the threshold applied (cumulative).
  for (const plan of plans.filter(p => p.t.reason === 'unknown_legality'))
    for (const x of plan.runnable) { if (plan.row.selected) { x.rec.skipped = 'slot_already_replaced'; continue; } tryOne(plan, x); }
  // Phase 2: budget proposals round-robin over slots (every slot's first proposal before any second one).
  const budgetPlans = plans.filter(p => p.t.reason === 'unpriced_rare_under_budget');
  for (let rank = 0; budgetPlans.some(p => p.runnable.length > rank); rank++)
    for (const plan of budgetPlans) { const x = plan.runnable[rank]; if (!x) continue; if (plan.row.selected) { x.rec.skipped = 'slot_has_passing_proposal'; continue; } tryOne(plan, x); }
  // Kit check: the passing budget proposals measured singly are measured together once, only when every one of them
  // is fully priced and their selection sum fits the budget (no PoB call otherwise). With applyBudget the cumulative
  // applied evaluation already is the kit measurement.
  const kit = budgetKit({ plans: budgetPlans, budgetChaos, applyBudget, lastApplied, base, run: extra => { const res = evaluate(changesWith(extra)); used++; return res; }, canRun: () => used < maxCalcs, judge: (res, members) => { const g = gateVerdict({ run: res.run, state: res.state, baseline, baselineFailures, request }); g.reasons = g.reasons.filter(r => r !== 'validation:item_unavailable_in_league' || members.some(m => stillUnavailable(res.state, applied, m.slot))); g.passed = g.reasons.length === 0; return g; } });
  const all = slots.flatMap(s => s.candidates);
  const unavailable = slots.filter(s => s.target === 'unavailable_in_league'), unknownSlots = slots.filter(s => s.target === 'unknown_legality');
  const budgetSelected = slots.filter(s => s.target === 'unpriced_rare_under_budget' && s.selected);
  const selectedNames = budgetSelected.map(s => s.candidates.find(c => c.id === s.selected)?.name).filter(Boolean);
  return { schema: SCHEMA, file, budget_chaos: budgetChaos, calcs: { used, limit: maxCalcs }, baseline: metricsOf(baseline), slots,
    changes: applied.size ? changesWith([]) : null, applied: [...applied.values()].map(x => ({ slot: x.slot, id: x.id })), kit,
    // The evaluation that carried the whole applied set (each selection is measured on top of the earlier ones).
    final: lastApplied && { calculation_id: lastApplied.run?.calculation_id ?? null, artifact: lastApplied.artifact }, final_run: lastApplied?.run ?? null,
    counts: { rares: rows.length, by_legality: count(rows.map(r => r.status)), unavailable: unavailable.length, unavailable_replaced: unavailable.filter(s => s.selected).length,
      // One unique counted once even if it passed in two slots (it can fill only one of them).
      unknown_targets: unknownSlots.length, unknown_replaced: unknownSlots.filter(s => s.selected).length, unknown_calcs: unknownUsed,
      budget_targets: slots.length - unavailable.length - unknownSlots.length, budget_with_passing_priced_proposal: budgetSelected.length - (selectedNames.length - new Set(selectedNames).size),
      budget_kit: kit.status,
      proposals: all.length, evaluated: all.filter(c => c.evaluated).length, passed: all.filter(c => c.gate?.passed).length, by_price_class: count(all.map(c => c.price.price_class)),
      passed_by_price_class: count(all.filter(c => c.gate?.passed).map(c => c.price.price_class)) },
    rules: ['market_reference is a dated snapshot reference, never a quote or confirmed budget', 'craft_estimated is an estimate, never a quote', 'unknown stays unknown with a reason; nothing is priced at zero', 'unavailable rares are applied only through a passing PoB gate; budget proposals are reported, applied only on request'] };
}
// Price of one proposal for the kit sum: classes kept apart (market reference / craft estimate); unknown or a lower-bound
// craft estimate makes the kit sum not fully priced.
function kitPrice(rows) {
  const by = { market_reference: 0, craft_estimated: 0 }, lower = [], unpriced = [];
  for (const r of rows) {
    const p = r.price;
    if (p.price_class === 'market_reference' && Number.isFinite(p.chaos)) by.market_reference += p.chaos;
    else if (p.price_class === 'craft_estimated' && Number.isFinite(p.chaos)) { by.craft_estimated += p.chaos; if (p.complete !== true) lower.push(r.slot); }
    else unpriced.push(r.slot);
  }
  const r2 = x => Math.round(x * 100) / 100;
  return { market_reference_chaos: r2(by.market_reference), craft_estimated_high_chaos: r2(by.craft_estimated), selection_sum_chaos: r2(by.market_reference + by.craft_estimated), lower_bound_slots: lower, unpriced_slots: unpriced,
    note: 'selection heuristic over the replaced slots only (market reference + craft p90); not a quote, not a budget verdict; the other items of the build are not in this sum' };
}
export function budgetKit({ plans, budgetChaos, applyBudget, lastApplied, base, run, canRun, judge }) {
  const members = plans.filter(p => p.row.selected).map(p => { const rec = p.row.candidates.find(c => c.id === p.row.selected); const x = p.runnable.find(r => r.rec === rec); return { slot: p.row.slot, id: rec.id, name: rec.name ?? null, price: rec.price, text: x?.c.text ?? null, rec }; });
  if (!members.length) return { status: 'no_passing_proposal', members: [] };
  const price = kitPrice(members), list = members.map(m => ({ slot: m.slot, id: m.id, name: m.name, price_class: m.price.price_class }));
  const head = { members: list, price, budget_chaos: budgetChaos };
  if (price.unpriced_slots.length || price.lower_bound_slots.length) return { ...head, status: 'not_fully_priced' };
  if (budgetChaos != null && price.selection_sum_chaos > budgetChaos) return { ...head, status: 'selection_sum_above_budget' };
  if (members.length === 1) return { ...head, status: 'passed', evaluated: false, basis: 'single member: its own measurement is the kit', gate: members[0].rec.gate, delta: members[0].rec.delta ?? null };
  if (applyBudget && lastApplied) return { ...head, status: 'passed', evaluated: false, basis: 'applied cumulatively: the last applied evaluation carries the kit', calculation_id: lastApplied.run?.calculation_id ?? null };
  if (!canRun()) return { ...head, status: 'omitted_budget' };
  let res; try { res = run(members.map(m => ({ slot: m.slot, text: m.text }))); } catch (e) { res = { run: { error: String(e.message).slice(0, 200) } }; }
  const gate = judge(res, members), metrics = metricsOf(res.run);
  return { ...head, status: gate.passed ? 'passed' : 'failed', evaluated: true, calculation_id: res.run?.calculation_id ?? null, gate, metrics, delta: deltaOf(metrics, base) };
}
// The legality failure of the evaluated XML belongs to the replaced slot only when that slot is still unavailable.
function stillUnavailable(state, applied, slot) {
  const items = state?.validation?.feasibility?.items ?? [];
  return items.some(i => i.legality_status === 'unavailable_in_league' && (i.slot === slot || applied.has(i.slot)));
}
const count = list => list.reduce((o, k) => ((o[k] = (o[k] ?? 0) + 1), o), {});

// ---------- price-class tie-break (wave 4, O; SYSTEM-ROADMAP P2) ----------
// Ledger classes that count as a confirmed price position (scoreboard-qa PRICE_CLASSES minus estimated/unknown).
export const CONFIRMED_COST_CLASSES = Object.freeze(['exact', 'market_snapshot_confirmed', 'craft_upper_bound_confirmed', 'rule_confirmed']);
export const TIE_BREAK_DEFAULTS = Object.freeze({ threshold: 0.1 });
// Confirmed positions of a complete-kit ledger (quoteKit components); null when there is no ledger.
export function confirmedPositions(ledger) {
  const rows = ledger?.components;
  if (!Array.isArray(rows)) return null;
  const confirmed = rows.filter(r => CONFIRMED_COST_CLASSES.includes(r.cost_class)).length;
  return { confirmed, total: rows.length, unknown: rows.filter(r => r.cost_class === 'unknown').length };
}
// A replacement proposal whose price can be confirmed: a unique with a dated poe.ninja line, or a complete craft estimate.
export const proposalConfirmed = price => price?.price_class === 'market_reference' || (price?.price_class === 'craft_estimated' && price.complete === true);
const pctOf = (x, y) => (Number.isFinite(x) && Number.isFinite(y) && y !== 0 ? Math.round((x / y - 1) * 1000) / 10 : null);
// Pure: among options within `threshold` of the strongest (priority metric and EHP, both relative), prefer the one with
// more confirmed price positions; equal counts keep the strongest. Gates are the caller's: pass only options that
// passed them. Unknown confirmation (null) never wins over a known count. Returns { order, record }: `order` = the
// chosen option first, the rest in their given order; `record.strength_cost` = what the choice costs against the
// strongest (percent, negative = weaker), visible in the generator report.
export function priceTieBreak(rows, { valueOf, ehpOf = () => null, confirmedOf, idOf = r => r?.id ?? null, threshold = TIE_BREAK_DEFAULTS.threshold, metric = 'boss_dps' } = {}) {
  const list = [...(rows ?? [])];
  const base = { schema: 'poe-price-tie-break/1', metric, threshold, considered: list.length };
  if (!list.length) return { order: list, record: { ...base, applied: false, reason: 'no_options' } };
  const strongest = list.filter(r => Number.isFinite(valueOf(r))).sort((a, b) => valueOf(b) - valueOf(a))[0] ?? list[0];
  const sv = valueOf(strongest), se = ehpOf(strongest);
  const near = list.filter(r => r === strongest || (Number.isFinite(valueOf(r)) && Number.isFinite(sv) && valueOf(r) >= (1 - threshold) * sv
    && (!Number.isFinite(se) || !Number.isFinite(ehpOf(r)) || ehpOf(r) >= (1 - threshold) * se)));
  const c = r => { const v = confirmedOf(r); return Number.isFinite(v) ? v : -1; };
  let chosen = strongest;
  for (const r of near) if (c(r) > c(chosen)) chosen = r;
  const row = r => ({ id: idOf(r), value: valueOf(r) ?? null, ehp: ehpOf(r) ?? null, confirmed: confirmedOf(r) ?? null });
  const record = { ...base, applied: chosen !== strongest, within_threshold: near.length, strongest: row(strongest), chosen: row(chosen),
    strength_cost: { [metric + '_pct']: chosen === strongest ? 0 : pctOf(valueOf(chosen), sv), ehp_pct: chosen === strongest ? 0 : pctOf(ehpOf(chosen), se) },
    reason: chosen !== strongest ? 'more_confirmed_price_positions_within_threshold' : near.length > 1 ? 'strongest_kept_no_option_with_more_confirmed' : 'no_option_within_threshold' };
  return { order: [chosen, ...list.filter(r => r !== chosen)], record };
}
