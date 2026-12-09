// Rare item appraisal: parse an item copied from the game (Ctrl+C or advanced Ctrl+Alt+C) or PoB item text,
// match its modifiers to pinned RePoE 3.30.0.4 mods (tier, roll quality, prefix/suffix, open affixes),
// compute trade-style pseudo totals and manual trade-search filters, and optionally measure its value
// for a build in the pinned PoB engine (equip in a slot, compare key stats with the unchanged build).
// Offline only: rare items have no market price in the local snapshots; the market part is a search
// suggestion, not a price.
import fs from 'node:fs';
import path from 'node:path';
import { flags, atomicJson, dbRoot } from './workspace.mjs';
import { checkItem } from './item-builder.mjs';
import { loadCatalog, influenceSuffix } from '../experiments/craft-lab/v2/catalog.mjs';
import { emptyItem, itemTags, capacity, isAffix } from '../experiments/craft-lab/v2/item.mjs';
import { tierInfo, pool as craftPool } from '../experiments/craft-lab/v2/draw.mjs';
import { renderRoll } from '../experiments/craft-lab/v2/export.mjs';
import { firstWeight } from '../experiments/craft-lab/engine.mjs';
import { classifyImplicit, specialSourceVerdict } from './item-legality.mjs';

const SCOPE = 'Mod matching uses pinned RePoE 3.30.0.4 (Craft Lab v2 catalog). Tiers and roll quality are descriptive; they are not a market price. '
  + 'Rare items have no price in the local snapshots (poe.ninja does not price rares); build value comes only from --check (PoB estimate, not a game test).';
const SLOT_BY_CLASS = { Helmet: 'Helmet', 'Body Armour': 'Body Armour', Gloves: 'Gloves', Boots: 'Boots', Belt: 'Belt', Amulet: 'Amulet', Ring: 'Ring 1',
  Shield: 'Weapon 2', Quiver: 'Weapon 2', Bow: 'Weapon 1', Claw: 'Weapon 1', Dagger: 'Weapon 1', 'Rune Dagger': 'Weapon 1', 'One Hand Axe': 'Weapon 1',
  'One Hand Mace': 'Weapon 1', 'One Hand Sword': 'Weapon 1', 'Thrusting One Hand Sword': 'Weapon 1', Sceptre: 'Weapon 1', Staff: 'Weapon 1',
  Warstaff: 'Weapon 1', 'Two Hand Axe': 'Weapon 1', 'Two Hand Mace': 'Weapon 1', 'Two Hand Sword': 'Weapon 1', Wand: 'Weapon 1' };
const INFLUENCES = Object.keys(influenceSuffix);
const FLAG_LINES = new Set(['Corrupted', 'Mirrored', 'Split', 'Unidentified', 'Synthesised Item', 'Fractured Item', 'Searing Exarch Item', 'Eater of Worlds Item']);
const MARKERS = ['implicit', 'crafted', 'enchant', 'fractured', 'scourge', 'crucible'];

// ---------- text helpers
const NUM = /-?\d+(?:\.\d+)?/g;
const template = line => String(line).toLowerCase().replace(NUM, '#').replace(/\s+/g, ' ').trim();
const numbers = line => (String(line).match(NUM) ?? []).map(Number);
// "+68(65-69) to maximum Life" (advanced copy) -> "+68 to maximum Life"; drop "— Unscalable Value" notes.
// PoB item text writes a rolled value as "(min-max)" with the roll in a "{range:r}" prefix (default 0.5);
// pinned ItemTools.lua applyRange: value = min + r * (max - min), a leading "-" negates it. Rounded to the
// endpoints' precision, the value stays inside its own range, which is all tier matching needs. Game text
// (Ctrl+Alt+C) instead shows "value(min-max)"; cleanLine below drops that annotation and keeps the value.
export function resolvePobRanges(line, range = null) {
  const r = Number.isFinite(range) ? Math.min(1, Math.max(0, range)) : 0.5;
  return String(line).replace(/([+-]?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g, (_, sign, a, b) => {
    const min = Number(a), max = Number(b), places = Math.max(...[a, b].map(x => (x.split('.')[1] ?? '').length));
    const scale = 10 ** places, lo = Math.min(min, max), hi = Math.max(min, max);
    let value = Math.min(hi, Math.max(lo, Math.round((min + r * (max - min)) * scale) / scale));
    if (sign === '-') value = -value;
    return (sign === '+' && value > 0 ? '+' : '') + String(value);
  });
}
const cleanLine = line => String(line).replace(/\((-?[\d.]+)-(-?[\d.]+)\)/g, '').replace(/\s+[—-]+\s+Unscalable Value$/i, '').trim();

// ---------- parsing
function parseHeader(line) {
  // { Prefix Modifier "Athlete's" (Tier: 2) — Life }  /  { Master Crafted Suffix Modifier "of Craft" (Rank: 1) }  /  { Implicit Modifier — Life }
  const body = line.replace(/^\{\s*/, '').replace(/\s*\}$/, '');
  const side = /\bPrefix\b/.test(body) ? 'prefix' : /\bSuffix\b/.test(body) ? 'suffix' : null;
  const kind = /Master Crafted/i.test(body) ? 'crafted' : /Implicit/i.test(body) ? 'implicit' : /Unique Modifier/i.test(body) ? 'unique' : side ? 'natural' : 'other';
  return { side, kind, fractured: /Fractured/i.test(body), name: /"([^"]+)"/.exec(body)?.[1] ?? null,
    tier: Number(/Tier:\s*(\d+)/.exec(body)?.[1] ?? NaN) || null, rank: Number(/Rank:\s*(\d+)/.exec(body)?.[1] ?? NaN) || null,
    eldritch: /Eater of Worlds|Searing Exarch/i.test(body) ? body : null, raw: line };
}

export function parseItemText(raw) {
  const text = String(raw ?? '').replace(/\r\n?/g, '\n').replace(/^﻿/, '');
  const all = text.split('\n').map(line => line.trim());
  const start = all.findIndex(line => /^Rarity:\s*/i.test(line));
  if (start < 0) throw new Error('Item text needs a "Rarity:" line (copy the item in game with Ctrl+C or Ctrl+Alt+C, or use PoB item text)');
  const format = all.includes('--------') ? 'game' : 'pob';
  const lines = all.slice(start);
  const rarity = lines[0].replace(/^Rarity:\s*/i, '').trim().toLowerCase();
  const item = { format, rarity, item_class_line: all.slice(0, start).find(line => /^Item Class:/i.test(line))?.replace(/^Item Class:\s*/i, '') ?? null,
    name: null, base_line: null, item_level: null, quality: 0, catalyst: null, catalyst_quality: null, sockets: null, influences: [], flags: [], advanced: false, implicits: [], mods: [], enchants: [], skipped: [], pob_affixes: [] };
  // Header: rare/unique have name + base; magic/normal a single line.
  let i = 1;
  const headerLines = [];
  while (i < lines.length && lines[i] !== '--------' && !/^[^{][^:]*:\s/.test(lines[i]) && headerLines.length < 2) headerLines.push(lines[i++]);
  if (['rare', 'unique'].includes(rarity) && headerLines.length >= 2) [item.name, item.base_line] = headerLines;
  else { item.base_line = headerLines[0] ?? null; if (headerLines[1]) i--; }
  const rest = lines.slice(i);

  // Split into sections (game) or one section (PoB).
  const sections = [];
  let current = [];
  for (const line of rest) { if (line === '--------') { if (current.length) sections.push(current); current = []; } else if (line) current.push(line); }
  if (current.length) sections.push(current);

  let pobImplicitsLeft = null;
  for (const section of sections) {
    // Game property/requirement sections contain "Key: value" lines and no mods; skip them whole.
    const propertySection = format === 'game' && section.some(line => !line.startsWith('{') && /^[^:]+:\s/.test(line) && !/^Item Level:/i.test(line));
    let header = null;
    for (const line of section) {
      if (/^Item Level:/i.test(line)) { item.item_level = Number(numbers(line)[0]); continue; }
      // Catalyst quality: game text "Quality (Resistance Modifiers): +20%", PoB text "Catalyst: Prismatic" + "CatalystQuality: 20".
      const catalystQuality = /^Quality \(([A-Za-z ]+) Modifiers\):/i.exec(line);
      if (catalystQuality) { item.catalyst = CATALYST_BY_DESCRIPTOR[catalystQuality[1]] ?? null; item.catalyst_quality = Number(numbers(line)[0] ?? 0); }
      if (/^Quality( \([^)]*\))?:/i.test(line)) { item.quality = Number(numbers(line)[0] ?? 0); continue; }
      if (format === 'pob' && /^Catalyst:\s*\S/.test(line)) { const name = line.replace(/^Catalyst:\s*/, '').trim(); item.catalyst = CATALYSTS[name] ? name : null; continue; }
      if (format === 'pob' && /^CatalystQuality:\s*\d/.test(line)) { item.catalyst_quality = Number(numbers(line)[0]); continue; }
      if (/^Sockets:/i.test(line)) { item.sockets = line.replace(/^Sockets:\s*/i, '').trim(); continue; }
      if (/^Implicits:\s*\d+/i.test(line)) { pobImplicitsLeft = Number(numbers(line)[0]); continue; }
      if (/^\{ .*\}$/.test(line)) { header = parseHeader(line); item.advanced = true; continue; }
      if (propertySection) { item.skipped.push(line); continue; }
      const influence = INFLUENCES.find(name => line === `${name} Item`);
      if (influence) { item.influences.push(influence); continue; }
      if (FLAG_LINES.has(line)) { item.flags.push(line); continue; }
      // PoB crafted item header "Prefix: {range:1}IncreasedLife8" / "Suffix: None": the affixes PoB rolled the lines from.
      const declared = format === 'pob' ? /^(Prefix|Suffix):\s*(?:\{range:([\d.]+)\})?\s*(\S+)\s*$/.exec(line) : null;
      if (declared) { if (declared[3] !== 'None') item.pob_affixes.push({ side: declared[1].toLowerCase(), id: declared[3], range: declared[2] != null ? Number(declared[2]) : null }); item.skipped.push(line); continue; }
      if (format === 'pob' && /^[A-Za-z][A-Za-z ]*:\s/.test(line)) { item.skipped.push(line); continue; }
      if (format === 'pob' && /^\{(tags|range|variant):[^}]*\}/.test(line) && !/\}\s*\S/.test(line)) { item.skipped.push(line); continue; }
      // Mod line: markers "(implicit)" etc. in game text, "{crafted}" etc. in PoB text.
      let body = line, marker = null, range = null;
      const seen = new Set();
      for (;;) {
        const pob = /^\{([a-z]+)(?::([^}]*))?\}/.exec(body);
        if (!pob) break;
        if (MARKERS.includes(pob[1])) { marker = pob[1]; seen.add(pob[1]); }
        if (pob[1] === 'exarch' || pob[1] === 'eater') seen.add(pob[1]);
        if (pob[1] === 'range' && Number.isFinite(Number(pob[2]))) range = Number(pob[2]);
        body = body.slice(pob[0].length);
      }
      if (format === 'pob') body = resolvePobRanges(body, range);
      const suffix = new RegExp(`\\s+\\((${MARKERS.join('|')})\\)$`).exec(body);
      if (suffix) { marker = suffix[1]; body = body.slice(0, suffix.index); }
      body = cleanLine(body);
      if (!body) continue;
      const entry = { text: body, header, ...(seen.has('exarch') || seen.has('eater') ? { eldritch_flag: seen.has('exarch') ? 'exarch' : 'eater' } : {}) };
      // Pinned Item.lua: "Implicits: N" counts enchant, scourge and implicit lines; inside it {enchant} or {crafted} is an
      // enchant (older exports wrote enchants as crafted), {scourge} a scourge line, anything else an implicit.
      if (format === 'pob' && pobImplicitsLeft > 0) {
        pobImplicitsLeft--;
        if (seen.has('enchant') || seen.has('crafted')) item.enchants.push(entry);
        else item.implicits.push({ ...entry, marker: seen.has('scourge') ? 'scourge' : 'implicit' });
        continue;
      }
      if (marker === 'implicit' || header?.kind === 'implicit') item.implicits.push({ ...entry, marker: 'implicit' });
      else if (marker === 'enchant') item.enchants.push(entry);
      else item.mods.push({ ...entry, marker: header?.kind === 'crafted' ? 'crafted' : header?.fractured ? 'fractured' : marker });
    }
  }
  if (format === 'game' && sections.length && rarity === 'unique') {
    // Unique flavour text sits in the last section; it is not a modifier. Keep it out of matching.
  }
  return item;
}

// ---------- catalogue indexes (built lazily, cached per process)
const cache = new WeakMap();
// Fallback when the Craft Lab translation cannot render a stat (5k+ mods in 3.30.0.4, among them every
// local "% increased Physical Damage" tier, freeze/bleed chance and the Focus bench crafts): the game text
// RePoE stores with the mod, "(110-134)% increased Physical Damage", "-(21-18)% to [Id|Item Rarity]".
// Eldritch "Presence" variants are excluded: their stored text omits the presence condition, so they
// would explain an ordinary line.
const RANGE_OR_NUM = /([+-]?)\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)|-?\d+(?:\.\d+)?/g;
export function textTemplates(mod) {
  if (!mod?.text || mod.stats?.some(stat => /^local_influence_mod_requires_/.test(stat.id))) return null;
  return String(mod.text).split('\n').map(raw => {
    const line = raw.replace(/\[([^|\]]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1');
    const lo = [], hi = [];
    const shape = line.replace(RANGE_OR_NUM, (match, sign, a, b) => {
      if (a === undefined) { lo.push(Number(match)); hi.push(Number(match)); return '#'; }
      const x = (sign === '-' ? -1 : 1) * Number(a), y = (sign === '-' ? -1 : 1) * Number(b);
      lo.push(Math.min(x, y)); hi.push(Math.max(x, y));
      return sign === '+' ? '+#' : '#';
    });
    return { templates: [template(shape)], lo, hi };
  });
}
function lineTemplates(cat, mod) {
  const low = mod.stats.map(stat => Math.min(stat.min, stat.max)), high = mod.stats.map(stat => Math.max(stat.min, stat.max));
  let a, b;
  try { a = renderRoll(cat, { id: mod.id, values: low }); b = renderRoll(cat, { id: mod.id, values: high }); } catch { return textTemplates(mod); }
  if (!a.length || a.length !== b.length) return null;
  return a.map((line, index) => {
    const lo = numbers(line), hi = numbers(b[index]);
    return { templates: [...new Set([template(line), template(b[index])])], lo: lo.map((v, k) => Math.min(v, hi[k] ?? v)), hi: lo.map((v, k) => Math.max(v, hi[k] ?? v)) };
  });
}
function indexMods(cat, mods) {
  const byTemplate = new Map(), info = new Map();
  for (const mod of mods) {
    if (!mod || info.has(mod.id)) continue;
    const lines = lineTemplates(cat, mod);
    if (!lines) continue;
    info.set(mod.id, { mod, lines });
    for (const t of new Set(lines.flatMap(line => line.templates))) {
      if (!byTemplate.has(t)) byTemplate.set(t, []);
      byTemplate.get(t).push(mod.id);
    }
  }
  return { byTemplate, info };
}
function catalogIndex(cat, key, build) {
  if (!cache.has(cat)) cache.set(cat, new Map());
  const store = cache.get(cat);
  if (!store.has(key)) store.set(key, build());
  return store.get(key);
}
// Every template a 3.30 mod usable on items can render, with the kinds of mods that render it (affix, unique,
// other): tells a stale or foreign line ("increased Rarity of Items found" became "to Item Rarity" in 3.30)
// from a merged or out-of-range one.
const ITEM_DOMAINS = new Set(['item', 'crafted', 'delve', 'veiled', 'unveiled', 'abyss_jewel', 'jewel']);
function templateKinds(cat) {
  return catalogIndex(cat, 'template-kinds', () => {
    const kinds = new Map();
    for (const mod of cat.mods.values()) {
      if (!ITEM_DOMAINS.has(mod.domain) || /Royale/.test(mod.id)) continue;
      const kind = isAffix(mod) ? 'affix' : mod.generation_type === 'unique' ? 'unique' : 'other';
      for (const line of lineTemplates(cat, mod) ?? []) for (const t of line.templates) { if (!kinds.has(t)) kinds.set(t, new Set()); kinds.get(t).add(kind); }
    }
    return kinds;
  });
}
// ---------- value scaling: catalyst quality and "modifier magnitudes" (rules of pinned PoB 2.68.1 Classes/Item.lua)
// Catalyst -> mod tags it scales (Item.lua catalystList/catalystTags); a matching mod is scaled by (100 + q)/100,
// q = CatalystQuality (PoB default 20). Game text names the catalyst by its descriptor (catalystDescriptorList).
export const CATALYSTS = { Abrasive: ['attack'], Accelerating: ['speed'], Dextral: ['suffix'], Fertile: ['life', 'mana', 'resource'], Imbued: ['caster'],
  Intrinsic: ['jewellery_attribute', 'attribute'], Noxious: ['physical_damage', 'chaos_damage'], Prismatic: ['jewellery_resistance', 'resistance'], Sinistral: ['prefix'],
  Tempering: ['jewellery_defense', 'defences', 'armour', 'evasion', 'energyshield'], Turbulent: ['jewellery_elemental', 'elemental_damage'], Unstable: ['critical'] };
const CATALYST_BY_DESCRIPTOR = { Attack: 'Abrasive', Speed: 'Accelerating', Suffix: 'Dextral', 'Life and Mana': 'Fertile', Caster: 'Imbued', Attribute: 'Intrinsic',
  'Physical and Chaos': 'Noxious', Resistance: 'Prismatic', Prefix: 'Sinistral', Defence: 'Tempering', Elemental: 'Turbulent', Critical: 'Unstable' };
// "N% increased|reduced [explicit|implicit|enchant] [tags] modifier magnitudes", "N% increased effect of suffixes",
// "[tags] modifier magnitudes are doubled" (Item.lua modMagnitudePattern; "defence" -> tag "defences").
export function magnitudeEffects(texts) {
  const out = [];
  for (const text of texts) {
    const line = String(text).toLowerCase().trim();
    let m = /(\d+)% (increased|reduced) ?([a-z ]*?) ?modifier magnitudes$/.exec(line), amount, words, multiplier = null;
    if (m) { amount = Number(m[1]) * (m[2] === 'reduced' ? -1 : 1); words = m[3]; }
    else if ((m = /(\d+)% (increased|reduced) effect of (suffix|prefix)es$/.exec(line))) { amount = Number(m[1]) * (m[2] === 'reduced' ? -1 : 1); words = m[3]; }
    else if ((m = /^([a-z ]*?) ?modifier magnitudes are doubled$/.exec(line))) { amount = 100; words = m[1]; multiplier = 2; }
    else continue;
    if (words === 'explicit physical and chaos damage') { out.push({ text, modType: 'explicit', tags: ['damage'], anyTags: ['physical', 'chaos'], quality: amount, multiplier }); continue; }
    let modType = null;
    const tags = [];
    for (let word of words.split(/\s+/).filter(Boolean)) {
      word = { defence: 'defences', enchantment: 'enchant' }[word] ?? word;
      if (['explicit', 'implicit', 'enchant'].includes(word)) modType = word; else tags.push(word);
    }
    out.push({ text, modType, tags, anyTags: null, quality: amount, multiplier });
  }
  return out;
}
// Value factor of one mod (modType: explicit | implicit): catalyst first, then magnitudes added (multiplied when
// doubled), as Item.lua builds valueScalar. Mod tags are RePoE implicit_tags plus prefix/suffix/unveiled.
export function scaleFactor(mod, modType, { catalyst = null, catalystQuality = null, effects = [] } = {}) {
  const tags = new Set([...(mod.implicit_tags ?? []), ...(['prefix', 'suffix'].includes(mod.generation_type) ? [mod.generation_type] : []), ...(mod.domain === 'unveiled' ? ['unveiled'] : [])]);
  let f = 1;
  if (catalyst && CATALYSTS[catalyst]?.some(t => tags.has(t))) f = (100 + (catalystQuality ?? 20)) / 100;
  for (const e of effects) {
    if (e.modType && e.modType !== modType) continue;
    if (!e.tags.every(t => tags.has(t)) || (e.anyTags && !e.anyTags.some(t => tags.has(t)))) continue;
    f = e.multiplier ? f * e.multiplier : f + e.quality / 100;
  }
  return f;
}
// Which values of a line template scale (PoB Data/ModScalability.lua, keyed by the line with values as "#",
// "+#" as "#"). A template without an entry is not scaled: a scaled value then stays unmatched (unknown), never
// guessed into range.
let scalability = null;
export function modScalability() {
  if (scalability) return scalability;
  scalability = new Map();
  try {
    const text = fs.readFileSync(path.join(dbRoot, 'vendor/pob/src/Data/ModScalability.lua'), 'utf8');
    for (const m of text.matchAll(/^\t\["((?:[^"\\]|\\.)*)"\] = \{(.*)\},?\r?$/gm))
      scalability.set(m[1].replace(/\\(.)/g, '$1').toLowerCase().replace(/\s+/g, ' ').trim(), [...m[2].matchAll(/isScalable = (true|false)/g)].map(x => x[1] === 'true'));
  } catch { /* no vendored PoB: nothing scales */ }
  return scalability;
}
// As PoB findScalableLine: keys with some values written back are tried first (largest first), the all-"#" key
// last; with ranges only fixed values can be written back. A written-back value never scales.
const subsets = (list, size) => (size === 0 ? [[]] : list.flatMap((x, i) => subsets(list.slice(i + 1), size - 1).map(rest => [x, ...rest])));
const fmtValue = v => String(Number.isInteger(v) ? v : Math.round(v * 100) / 100);
function scalableFlags(row) {
  const table = modScalability();
  for (const t of row.templates) {
    if ((t.match(/#/g) ?? []).length !== row.lo.length) continue;
    const fixed = row.lo.map((v, k) => (v === row.hi[k] ? k : -1)).filter(k => k >= 0);
    for (let size = fixed.length; size >= 0; size--) for (const subset of subsets(fixed, size)) {
      let k = -1;
      const key = t.replace(/#/g, () => { k++; return subset.includes(k) ? fmtValue(Math.abs(row.lo[k])) : '#'; }).replace(/\+#/g, '#');
      const flags = table.get(key);
      if (!flags) continue;
      let j = 0;
      return row.lo.map((_, p) => (subset.includes(p) ? false : flags[j++] ?? false));
    }
  }
  return null;
}
// Scaled copy of a line range: integer bounds floor/ceil (the game floors catalysed values; PoB rounds), so both
// rounding conventions stay inside.
function scaleLines(lines, f) {
  return lines.map(row => {
    const flags = scalableFlags(row);
    if (!flags) return row;
    const lo = [], hi = [];
    row.lo.forEach((v, k) => {
      if (!flags[k]) { lo.push(v); hi.push(row.hi[k]); return; }
      const a = Math.min(v * f, row.hi[k] * f), b = Math.max(v * f, row.hi[k] * f), integer = Number.isInteger(v) && Number.isInteger(row.hi[k]);
      lo.push(integer ? Math.floor(a + 1e-9) : a); hi.push(integer ? Math.ceil(b - 1e-9) : b);
    });
    return { ...row, lo, hi };
  });
}
function scaleIndex(idx, factorOf) {
  const info = new Map();
  for (const [id, row] of idx.info) { const f = factorOf(row.mod); info.set(id, f === 1 ? row : { ...row, lines: scaleLines(row.lines, f), scale: f }); }
  return { byTemplate: idx.byTemplate, info };
}
function mergeIndexes(...list) {
  const out = { byTemplate: new Map(), info: new Map() };
  for (const idx of list) {
    for (const [k, v] of idx.info) if (!out.info.has(k)) out.info.set(k, v);
    for (const [t, ids] of idx.byTemplate) out.byTemplate.set(t, [...new Set([...(out.byTemplate.get(t) ?? []), ...ids])]);
  }
  return out;
}

function benchMods(cat, itemClass) {
  const ids = new Set();
  for (const recipe of cat.recipes.values()) if (recipe.actions?.add_explicit_mod && recipe.item_classes.includes(itemClass)) ids.add(recipe.actions.add_explicit_mod);
  return [...ids].map(id => cat.mods.get(id)).filter(Boolean);
}

// ---------- base resolution
function resolveBase(cat, parsed) {
  const warnings = [];
  let line = (parsed.base_line ?? '').replace(/^(Synthesised|Superior)\s+/i, '').trim();
  const byName = name => [...cat.bases.values()].filter(base => base.name.toLowerCase() === name.toLowerCase());
  let matches = byName(line);
  if (!matches.length && parsed.rarity === 'magic') {
    // Magic name "Athlete's Two-Stone Ring of the Fox": longest base name contained in it.
    const found = [...cat.bases.values()].filter(base => line.includes(base.name)).sort((a, b) => b.name.length - a.name.length);
    if (found.length) matches = byName(found[0].name);
  }
  if (!matches.length) throw new Error(`Unknown base "${parsed.base_line}"; unidentified, unique-only or non-craftable bases are not supported`);
  if (matches.length > 1) {
    // Same name, different implicits (e.g. Two-Stone Ring): choose by implicit templates.
    const implicitTemplates = new Set(parsed.implicits.map(row => template(row.text)));
    const scored = matches.map(base => ({ base, score: base.implicits.filter(id => {
      const lines = lineTemplates(cat, cat.mods.get(id)) ?? [];
      return lines.some(row => row.templates.some(t => implicitTemplates.has(t)));
    }).length })).sort((a, b) => b.score - a.score);
    if (scored[0].score === (scored[1]?.score ?? -1)) warnings.push({ code: 'ambiguous_base', detail: `${matches.length} bases named ${line}; chose ${scored[0].base.id}` });
    return { base: scored[0].base, warnings };
  }
  return { base: matches[0], warnings };
}

// ---------- matching
const TOL = 1e-6;
function fits(candidate, nums) {
  if (candidate.lo.length !== nums.length) return false;
  return nums.every((value, k) => {
    const tol = Number.isInteger(value) && Number.isInteger(candidate.lo[k]) ? TOL : 0.051;
    return value >= candidate.lo[k] - tol && value <= candidate.hi[k] + tol;
  });
}
// Options for covering line `index` with one mod: the mod's other lines must match other unused lines.
function optionsFor(index, lines, used, idx, allowed) {
  const line = lines[index], ids = idx.byTemplate.get(line.template) ?? [], result = [];
  for (const id of ids) {
    if (allowed && !allowed(id)) continue;
    const { mod, lines: modLines } = idx.info.get(id);
    const anchor = modLines.findIndex(row => row.templates.includes(line.template) && fits(row, line.nums));
    if (anchor < 0) continue;
    const assignment = new Array(modLines.length).fill(null);
    assignment[anchor] = index;
    const taken = new Set([index]);
    let ok = true;
    for (let k = 0; k < modLines.length && ok; k++) {
      if (k === anchor) continue;
      const j = lines.findIndex((other, n) => !used.has(n) && !taken.has(n) && other.marker === line.marker && modLines[k].templates.includes(other.template) && fits(modLines[k], other.nums));
      if (j < 0) ok = false; else { assignment[k] = j; taken.add(j); }
    }
    if (ok) result.push({ mod, lines: assignment });
  }
  return result;
}
// Exhaustive search over line covers (items have <= ~10 explicit lines). Best = most lines matched, capacity respected, fewest mods.
function solve(lines, idx, { allowed, cap, maxSolutions = 6 } = {}) {
  const best = [];
  const score = state => [state.matched, state.capOk ? 1 : 0, -state.mods.length];
  const better = (a, b) => { for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] > b[k]; return false; };
  let budget = 20000;
  function walk(used, mods, unmatched) {
    if (--budget < 0) return;
    const next = lines.findIndex((_, n) => !used.has(n) && !unmatched.includes(n));
    if (next < 0) {
      const sides = { prefix: 0, suffix: 0 }, groups = new Set();
      let groupOk = true;
      for (const row of mods) { if (sides[row.mod.generation_type] !== undefined) sides[row.mod.generation_type]++; for (const g of row.mod.groups) { if (groups.has(g)) groupOk = false; groups.add(g); } }
      const capOk = groupOk && (!cap || (sides.prefix <= cap.prefix && sides.suffix <= cap.suffix));
      const state = { mods: [...mods], unmatched: [...unmatched], matched: lines.length - unmatched.length, capOk };
      best.push(state);
      best.sort((a, b) => better(score(a), score(b)) ? -1 : better(score(b), score(a)) ? 1 : 0);
      if (best.length > maxSolutions) best.pop();
      return;
    }
    const options = optionsFor(next, lines, used, idx, allowed);
    for (const option of options) {
      const nextUsed = new Set(used); option.lines.forEach(n => nextUsed.add(n));
      walk(nextUsed, [...mods, option], unmatched);
    }
    walk(used, mods, [...unmatched, next]);
  }
  walk(new Set(), [], []);
  return { best: best[0] ?? { mods: [], unmatched: lines.map((_, n) => n), matched: 0, capOk: true }, alternatives: best.slice(1), exhausted: budget < 0 };
}

// Merged lines (plain copy): the game shows mods with the same stat as one summed line, so a hybrid's line can sit
// inside a bigger line while its other line sits in another one ("278% increased Physical Damage" = hybrid
// physical/accuracy + single physical; "+207 to Accuracy Rating" = the hybrid's accuracy line). Positions `order`
// (explicit line indexes) are re-explained together: every mod of `idx` puts each of its lines on a position with
// the same template, a position takes 1..maxPerLine contributions whose summed ranges must contain its value, mods
// share no affix group with each other or with `groups`, and prefix/suffix counts stay within `cap`. Depth-first,
// fewest contributions first; the first complete cover is an existence proof of a legal grouping, not the
// author's exact one. Returns [{ mod, lines, merged }] or null.
export function solveSums(lines, order, idx, { groups = new Set(), sides = { prefix: 0, suffix: 0 }, cap = null, maxPerLine = 3, budget = 20000 } = {}) {
  const contrib = order.map(() => []), chosen = [];
  const used = new Set(groups), side = { ...sides }, ids = new Set();
  const sum = list => ({ lo: list[0].lo.map((_, k) => list.reduce((s, c) => s + c.lo[k], 0)), hi: list[0].hi.map((_, k) => list.reduce((s, c) => s + c.hi[k], 0)) });
  const fitsAt = i => contrib[i].length > 0 && fits(sum(contrib[i]), lines[order[i]].nums);
  const over = i => { if (!contrib[i].length) return false; const s = sum(contrib[i]); return s.lo.some((v, k) => contrib[i].every(c => c.lo[k] >= 0) && v > lines[order[i]].nums[k] + 0.051); };
  const candidates = i => [...new Set(idx.byTemplate.get(lines[order[i]].template) ?? [])].sort().map(id => idx.info.get(id)).filter(Boolean);
  let left = budget, found = null;
  // Every way to place the mod's lines: line `anchor` on position i, the other lines on distinct open positions > i.
  function placements(info, i) {
    const out = [];
    info.lines.forEach((row, anchor) => {
      if (!row.templates.includes(lines[order[i]].template) || row.lo.length !== lines[order[i]].nums.length) return;
      const walk = (k, taken) => {
        if (k === info.lines.length) { out.push([...taken]); return; }
        if (k === anchor) { taken[k] = i; walk(k + 1, taken); return; }
        for (let p = i + 1; p < order.length; p++) {
          const line = lines[order[p]];
          if (taken.includes(p) || !info.lines[k].templates.includes(line.template) || info.lines[k].lo.length !== line.nums.length || contrib[p].length >= maxPerLine) continue;
          taken[k] = p; walk(k + 1, taken); taken[k] = undefined;
        }
      };
      walk(0, new Array(info.lines.length));
    });
    return out;
  }
  function dfs(i) {
    if (found || --left < 0) return;
    if (i === order.length) { found = chosen.map(row => ({ ...row })); return; }
    if (fitsAt(i)) dfs(i + 1);
    if (found || contrib[i].length >= maxPerLine) return;
    for (const info of candidates(i)) {
      const mod = info.mod;
      if (ids.has(mod.id) || mod.groups.some(g => used.has(g))) continue;
      const s = mod.generation_type;
      if (cap && s in side && side[s] + 1 > cap[s]) continue;
      for (const place of placements(info, i)) {
        place.forEach((p, k) => contrib[p].push(info.lines[k]));
        if (!place.some(p => over(p))) {
          ids.add(mod.id); mod.groups.forEach(g => used.add(g)); if (s in side) side[s]++;
          chosen.push({ mod, positions: place });
          dfs(i);
          chosen.pop(); ids.delete(mod.id); mod.groups.forEach(g => used.delete(g)); if (s in side) side[s]--;
        }
        place.forEach(p => contrib[p].pop());
        if (found || left < 0) return;
      }
    }
  }
  dfs(0);
  if (!found) return null;
  const count = order.map(() => 0);
  for (const row of found) for (const p of row.positions) count[p]++;
  return found.map(row => ({ mod: row.mod, lines: row.positions.map(p => order[p]), merged: row.positions.some(p => count[p] > 1) }));
}

const typeKey = mod => `${mod.generation_type}|${mod.type}`;
function tierOf(cat, item, mod, tags) {
  const info = tierInfo(cat, item, mod, tags);
  if (info.tier !== null) return { tier: info.tier, count: info.count, scope: 'base_ilvl' };
  // Out of the base/ilvl pool (essence, influence without the flag, veiled...): rank among all tiers of the type.
  const rows = (cat.byType.get(`${mod.domain}|${mod.generation_type}|${mod.type}`) ?? []).filter(row => !/Royale/.test(row.id))
    .sort((a, b) => b.required_level - a.required_level || (a.id < b.id ? -1 : 1));
  const index = rows.findIndex(row => row.id === mod.id);
  return { tier: index < 0 ? null : index + 1, count: rows.length, scope: 'unfiltered_type' };
}
function rollQuality(modLines, assignment, lines) {
  const parts = [];
  assignment.forEach((n, k) => {
    const row = modLines[k];
    lines[n].nums.forEach((value, p) => { const span = row.hi[p] - row.lo[p]; parts.push(span > 0 ? (value - row.lo[p]) / span : 1); });
  });
  return parts.length ? Math.round(1000 * parts.reduce((a, b) => a + b, 0) / parts.length) / 1000 : null;
}

// ---------- pseudo totals (trade-site style, from all lines)
export function pseudoTotals(lines) {
  const total = { life: 0, energy_shield: 0, mana: 0, fire_res: 0, cold_res: 0, lightning_res: 0, chaos_res: 0, strength: 0, dexterity: 0, intelligence: 0, movement_speed: 0 };
  for (const text of lines) {
    let m;
    if ((m = /^\+(\d+) to maximum (Life|Energy Shield|Mana)$/.exec(text))) total[{ Life: 'life', 'Energy Shield': 'energy_shield', Mana: 'mana' }[m[2]]] += Number(m[1]);
    else if ((m = /^\+(\d+)% to (.+?) Resistances?$/.exec(text)) && !/maximum/i.test(m[2])) {
      const names = /all Elemental/i.test(m[2]) ? ['Fire', 'Cold', 'Lightning'] : m[2].split(/\s+and\s+|,\s*/);
      for (const name of names) { const key = `${name.trim().toLowerCase()}_res`; if (key in total) total[key] += Number(m[1]); }
    } else if ((m = /^\+(\d+) to (.+)$/.exec(text)) && /^(all Attributes|Strength|Dexterity|Intelligence)( and (Strength|Dexterity|Intelligence))?$/.test(m[2])) {
      const names = /all Attributes/.test(m[2]) ? ['Strength', 'Dexterity', 'Intelligence'] : m[2].split(' and ');
      for (const name of names) total[name.toLowerCase()] += Number(m[1]);
    } else if ((m = /^(\d+)% increased Movement Speed$/.exec(text))) total.movement_speed += Number(m[1]);
  }
  const elemental = total.fire_res + total.cold_res + total.lightning_res;
  return { ...total, total_life_with_strength: total.life + Math.floor(total.strength / 2), total_elemental_resistance: elemental, total_resistance: elemental + total.chaos_res };
}

// ---------- appraisal
// PoB crafted item text whose "Implicits: N" also counts an explicit line (authored seed exports): a single-line
// affix declared in the Prefix:/Suffix: header, written nowhere among the explicit lines, reclaims the line of the
// implicit block (not Eldritch, not explained by the base implicits) that its 3.30 range renders. Moves the line in
// `parsed`; returns the reclaimed { id, text }.
function reclaimHeaderAffixes(cat, parsed, base) {
  if (parsed.format !== 'pob' || !parsed.pob_affixes?.length || !parsed.implicits.length) return [];
  const asLine = row => ({ template: template(row.text), nums: numbers(row.text) });
  const fitsAny = (idx, line) => (idx.byTemplate.get(line.template) ?? []).some(id => idx.info.get(id).lines.some(row => row.templates.includes(line.template) && fits(row, line.nums)));
  const baseIdx = indexMods(cat, base.implicits.map(id => cat.mods.get(id)));
  const out = [];
  for (const affix of parsed.pob_affixes) {
    const mod = cat.mods.get(affix.id);
    if (!mod || !isAffix(mod)) continue;
    const idx = indexMods(cat, [mod]);
    if (idx.info.get(mod.id)?.lines.length !== 1) continue;
    if (parsed.mods.some(row => fitsAny(idx, asLine(row)))) continue;
    const k = parsed.implicits.findIndex(row => row.marker === 'implicit' && !row.eldritch_flag && fitsAny(idx, asLine(row)) && !fitsAny(baseIdx, asLine(row)));
    if (k < 0) continue;
    const [row] = parsed.implicits.splice(k, 1);
    parsed.mods.push({ text: row.text, header: null, marker: null });
    out.push({ id: mod.id, text: row.text });
  }
  return out;
}
// Every 3.30 item mod (any kind) rendering a template: a closed-world check that a line cannot exist at all.
function templateMods(cat) {
  return catalogIndex(cat, 'template-mods', () => {
    const out = new Map();
    for (const mod of cat.mods.values()) {
      if (!ITEM_DOMAINS.has(mod.domain) || /Royale/.test(mod.id)) continue;
      for (const row of lineTemplates(cat, mod) ?? []) for (const t of row.templates) { if (!out.has(t)) out.set(t, []); out.get(t).push({ mod, row }); }
    }
    return out;
  });
}
// An unmatched natural line whose text only affixes of one mod group render, with a value no tier of that group
// rolls: one group gives one mod per item, so no sum or other source explains it (stale range of an older patch).
// Returns the group or null. Only for unscaled items: a catalyst or magnitude line could move the value.
function legacyExplicitGroup(cat, line) {
  if (!line.nums.length) return null;
  const rows = templateMods(cat).get(line.template) ?? [];
  if (!rows.length || !rows.every(({ mod }) => isAffix(mod) && mod.groups?.length === 1)) return null;
  const groups = new Set(rows.map(({ mod }) => mod.groups[0]));
  if (groups.size !== 1 || rows.some(({ row }) => fits(row, line.nums))) return null;
  return [...groups][0];
}

// Item text with "CatalystQuality" but no catalyst name (the type got lost on export): values may be scaled by any
// catalyst. A catalyst is inferred only when it leaves no unmatched line and no natural mod outside the base pool,
// i.e. an existence proof of a legal item with these values; otherwise the unscaled appraisal is kept.
export function appraiseItem(rawText, cat = loadCatalog()) {
  const first = appraiseCore(rawText, cat);
  const parsed = parseItemText(rawText);
  if (!(parsed.catalyst_quality > 0) || parsed.catalyst || first.rarity === 'unique') return first;
  const issues = a => a.unmatched_mods.length + a.unmatched_implicits.length + a.mods.filter(m => m.kind === 'natural' && !m.in_base_pool).length;
  if (!issues(first)) return first;
  for (const catalyst of Object.keys(CATALYSTS)) {
    let a;
    try { a = appraiseCore(rawText, cat, { catalyst }); } catch { continue; }
    if (issues(a)) continue;
    a.warnings.push({ code: 'catalyst_type_inferred', detail: `CatalystQuality ${parsed.catalyst_quality} without a catalyst name; ${catalyst} explains every line (existence of a legal item, not the author's catalyst)` });
    return a;
  }
  first.warnings.push({ code: 'catalyst_type_unknown', detail: `CatalystQuality ${parsed.catalyst_quality} without a catalyst name; no single catalyst explains every line` });
  return first;
}

function appraiseCore(rawText, cat, { catalyst = null } = {}) {
  const parsed = parseItemText(rawText);
  if (catalyst && !parsed.catalyst) parsed.catalyst = catalyst;
  const warnings = [];
  if (parsed.flags.includes('Unidentified')) throw new Error('Unidentified item: identify it first; unidentified mods cannot be appraised');
  if (parsed.rarity === 'unique') return { game: 'poe1', patch: '3.30', rarity: 'unique', name: parsed.name, base: parsed.base_line,
    note: `Uniques are priced by name: run "price get ${parsed.name}" (check --variant) or "analyze candidates <xml> --kind uniques".`, game_tested: false };
  if (!['rare', 'magic', 'normal'].includes(parsed.rarity)) throw new Error(`Unsupported rarity ${parsed.rarity}`);
  const { base, warnings: baseWarnings } = resolveBase(cat, parsed);
  warnings.push(...baseWarnings);
  const reclaimed = reclaimHeaderAffixes(cat, parsed, base);
  if (reclaimed.length) warnings.push({ code: 'pob_implicit_count_includes_affix', detail: reclaimed.map(r => `"${r.text}" read as explicit ${r.id} (declared in the Prefix/Suffix header, counted in "Implicits:")`).join('; ') });
  if (base.domain !== 'item') warnings.push({ code: 'non_equipment_domain', detail: `Base domain ${base.domain}: only equipment appraisal is verified` });
  const itemLevel = parsed.item_level ?? 100;
  if (parsed.item_level == null) warnings.push({ code: 'item_level_unknown', detail: 'No "Item Level:" line; tiers are computed for ilvl 100' });
  const item = emptyItem(base, itemLevel);
  item.rarity = parsed.rarity;
  item.influences = parsed.influences.filter(name => { try { return !!influenceSuffix[name]; } catch { return false; } });
  const tags = itemTags(cat, item);
  const corrupted = parsed.flags.includes('Corrupted'), mirrored = parsed.flags.includes('Mirrored');
  // Value scaling read from the item text (catalyst quality; magnitude lines such as Simplex Amulet "100% increased
  // Explicit Modifier magnitudes" or a Heist enchant): mod ranges are scaled from the data before matching. The
  // magnitude line's own source is judged by the legality layer like any other line.
  const scaling = { catalyst: parsed.catalyst, catalystQuality: parsed.catalyst_quality,
    effects: magnitudeEffects([...parsed.implicits, ...parsed.enchants, ...parsed.mods].map(row => row.text)) };
  const scaled = !!(scaling.catalyst || scaling.effects.length);
  const scaleFor = modType => idx => (scaled ? scaleIndex(idx, mod => scaleFactor(mod, modType, scaling)) : idx);
  if (scaled) warnings.push({ code: 'scaled_values', detail: [scaling.catalyst ? `catalyst ${scaling.catalyst} ${scaling.catalystQuality ?? 20}%` : null, ...scaling.effects.map(e => e.text)].filter(Boolean).join('; ') });

  // Implicits, staged by source: lines the base explains stay base implicits even when other lines are eldritch
  // or corrupted (one unmatched line used to re-solve every line against the whole domain, so "+23% to Chaos
  // Resistance" on an Amethyst Ring became a unique's implicit). Eldritch pools only for flagged items; within a
  // source, mods that can spawn on this base in 3.30 are tried before zero-weight (legacy) ones.
  const implicitLines = parsed.implicits.map(row => ({ text: row.text, template: template(row.text), nums: numbers(row.text), marker: 'implicit', eldritch_flag: row.eldritch_flag ?? null }));
  const baseImplicitIdx = scaleFor('implicit')(indexMods(cat, base.implicits.map(id => cat.mods.get(id))));
  const eldritch = parsed.flags.some(f => f === 'Searing Exarch Item' || f === 'Eater of Worlds Item') || implicitLines.some(line => line.eldritch_flag);
  const domainImplicits = () => (cat.byDomain.get(base.domain) ?? []).filter(mod => !isAffix(mod) && !/Royale/.test(mod.id));
  const spawnable = mod => firstWeight(mod.spawn_weights, tags, 0) > 0;
  const tagKey = [...tags].sort().join(',');
  const pool = (key, keep) => () => scaleFor('implicit')(catalogIndex(cat, `implicit:${base.domain}:${key}`, () => indexMods(cat, domainImplicits().filter(keep))));
  const isEldritch = mod => ['searing_exarch_implicit', 'eater_of_worlds_implicit'].includes(mod.generation_type);
  const stages = [() => baseImplicitIdx,
    ...(eldritch ? [pool(`eldritch:${tagKey}`, mod => isEldritch(mod) && spawnable(mod))] : []),
    pool(`corrupted:${tagKey}`, mod => mod.generation_type === 'corrupted' && spawnable(mod)),
    ...(eldritch ? [pool('eldritch', isEldritch)] : []),
    pool('corrupted', mod => mod.generation_type === 'corrupted'),
    pool('all', () => true)];
  let remaining = implicitLines.map((_, i) => i);
  const stagedMods = [];
  for (const [k, stage] of stages.entries()) {
    if (!remaining.length) break;
    const sub = solve(remaining.map(i => implicitLines[i]), stage(), k === stages.length - 1 ? { maxSolutions: 2 } : {});
    for (const row of sub.best.mods) stagedMods.push({ ...row, lines: row.lines.map(n => remaining[n]) });
    remaining = sub.best.unmatched.map(n => remaining[n]);
  }
  stagedMods.sort((a, b) => Math.min(...a.lines) - Math.min(...b.lines));
  const implicits = stagedMods.map(row => ({ id: row.mod.id, type: row.mod.type, generation_type: row.mod.generation_type,
    from_base: base.implicits.includes(row.mod.id), lines: row.lines.map(n => implicitLines[n].text) }));
  const unmatchedImplicits = remaining.map(n => implicitLines[n].text);
  // A line with the template of this base's implicit but outside its 3.30 range (stale text from an older patch).
  const legacyBaseImplicit = n => {
    if (stagedMods.some(row => row.mod && base.implicits.includes(row.mod.id) && row.lines.includes(n))) return null;
    const line = implicitLines[n];
    // A base implicit already explained by another line cannot be this line's stale version too.
    const used = new Set(stagedMods.map(row => row.mod?.id));
    for (const [id, info] of baseImplicitIdx.info) if (!used.has(id) && info.lines.some(row => row.templates.includes(line.template) && !fits(row, line.nums))) return id;
    return null;
  };

  // Explicit affixes: natural/fractured lines against the base pool (then all affixes), crafted against bench options.
  const explicitLines = parsed.mods.map(row => ({ text: row.text, template: template(row.text), nums: numbers(row.text), marker: row.marker === 'crafted' ? 'crafted' : 'natural',
    fractured: row.marker === 'fractured' || !!row.header?.fractured, header: row.header }));
  const poolIds = new Set(craftPool(cat, item, { ignore_capacity: true, ignore_level: true }).rows.map(row => row.id));
  const poolIdx = scaleFor('explicit')(catalogIndex(cat, `pool:${base.id}:${[...tags].sort().join(',')}`, () => indexMods(cat, [...poolIds].map(id => cat.mods.get(id)))));
  // Veiled (unveiled) affixes that can spawn on this item: Veiled Chaos / Veiled Exalted then unveil (core in 3.30,
  // craft-lab rules veiled.*), e.g. "(25-30)% increased Movement Speed / (10-12)% ... if you haven't been Hit Recently".
  const veiledIdx = scaleFor('explicit')(catalogIndex(cat, `veiled:${tagKey}`, () => indexMods(cat, (cat.candidates.get('unveiled:affix') ?? []).filter(spawnable))));
  // Fallback for lines outside the base pool: every affix of the domain, then fossil-forced mods (Hollow Fossil's
  // "Has 1 Abyssal Socket" lives in the delve domain), unveiled mods and bench mods (an unmarked crafted line).
  // Insertion order keeps ordinary affixes first on equal fits; a bench match stays visible as such to the legality check.
  let affixScaled = null;
  const affixIndex = () => (affixScaled ??= scaleFor('explicit')(catalogIndex(cat, `affix:${base.domain}`, () => indexMods(cat, [
    ...(cat.candidates.get(base.domain + ':affix') ?? []).filter(mod => !/Royale/.test(mod.id)),
    ...(base.domain === 'item' ? [...cat.fossils.values()].flatMap(f => [...(f.forced_mods ?? []), ...(f.added_mods ?? [])]).map(id => cat.mods.get(id)) : []),
    ...(base.domain === 'item' ? cat.candidates.get('unveiled:affix') ?? [] : []),
    ...(base.domain === 'item' ? [...cat.mods.values()].filter(mod => mod.domain === 'crafted' && isAffix(mod)) : [])]))));
  // Off-pool mods with a 3.30 source on this item (essence of its class, fossil forced on its tags, spawnable veiled
  // mod) are tried before the rest of the domain, so an equal fit never lands on a mod of another class or ilvl.
  const sourcedIdx = scaleFor('explicit')(catalogIndex(cat, `sourced:${base.item_class}:${tagKey}`, () => indexMods(cat, [
    ...[...cat.essences.values()].map(e => e.mods?.[base.item_class]).filter(Boolean).map(id => cat.mods.get(id)),
    ...[...cat.fossils.values()].filter(fossil => (fossil.allowed_tags ?? []).some(t => tags.has(t))).flatMap(fossil => fossil.forced_mods ?? []).map(id => cat.mods.get(id)),
    ...(cat.candidates.get('unveiled:affix') ?? []).filter(spawnable)].filter(Boolean))));
  let fallbackMerged = null;
  const fallbackIdx = () => (fallbackMerged ??= mergeIndexes(sourcedIdx, affixIndex()));
  const benchIdx = scaleFor('explicit')(catalogIndex(cat, `bench:${base.item_class}`, () => indexMods(cat, benchMods(cat, base.item_class))));
  // Affix limits changed by a matched implicit (Simplex Amulet "-2 Prefix Modifiers allowed / -1 Suffix Modifier allowed").
  const capDelta = { prefix: 0, suffix: 0 };
  for (const row of stagedMods) for (const stat of row.mod.stats ?? []) {
    if (stat.id === 'local_maximum_prefixes_allowed_+') capDelta.prefix += stat.min;
    if (stat.id === 'local_maximum_suffixes_allowed_+') capDelta.suffix += stat.min;
  }
  const baseCap = capacity(cat, item);
  const cap = capDelta.prefix || capDelta.suffix ? { ...baseCap, prefix: Math.max(0, baseCap.prefix + capDelta.prefix), suffix: Math.max(0, baseCap.suffix + capDelta.suffix),
    total: Math.max(0, baseCap.prefix + capDelta.prefix) + Math.max(0, baseCap.suffix + capDelta.suffix), modified_by_implicit: true } : baseCap;
  const merged = { byTemplate: new Map(), info: new Map() };
  for (const idx of [poolIdx, benchIdx]) { for (const [k, v] of idx.info) merged.info.set(k, v); for (const [t, ids] of idx.byTemplate) merged.byTemplate.set(t, [...(merged.byTemplate.get(t) ?? []), ...ids]); }
  const allowedFor = line => id => line.marker === 'crafted' ? benchIdx.info.has(id) : poolIdx.info.has(id);
  let ambiguous = false, solution, exactGrouping = false;
  if (parsed.advanced && explicitLines.some(line => line.header)) {
    // Advanced copy: each header owns its lines -> match per group (exact, no cross-mod ambiguity).
    const groups = [];
    for (const [n, line] of explicitLines.entries()) {
      const last = groups.at(-1);
      if (last && line.header && last.header === line.header) last.indexes.push(n); else groups.push({ header: line.header, indexes: [n] });
    }
    solution = { mods: [], unmatched: [] };
    exactGrouping = true;
    for (const group of groups) {
      const sub = group.indexes.map(n => explicitLines[n]);
      const sideOk = id => !group.header?.side || (merged.info.get(id) ?? fallbackIdx().info.get(id))?.mod.generation_type === group.header.side;
      let found = solve(sub, merged, { allowed: id => allowedFor(sub[0])(id) && sideOk(id) }).best;
      if (found.unmatched.length && sub[0].marker !== 'crafted') found = solve(sub, fallbackIdx(), { allowed: sideOk }).best;
      solution.mods.push(...found.mods.map(row => ({ ...row, lines: row.lines.map(k => group.indexes[k]), header: group.header })));
      solution.unmatched.push(...found.unmatched.map(k => group.indexes[k]));
    }
  } else {
    const result = solve(explicitLines, merged, { allowed: null, cap });
    // Crafted lines must use bench mods, natural lines pool mods.
    const valid = state => state.mods.every(row => row.lines.every(n => allowedFor(explicitLines[n])(row.mod.id)));
    solution = [result.best, ...result.alternatives].find(valid) ?? result.best;
    const sameMatch = [result.best, ...result.alternatives].filter(state => valid(state) && state.matched === solution.matched && state.capOk === solution.capOk);
    const signature = state => state.mods.map(row => typeKey(row.mod)).sort().join(';');
    ambiguous = new Set(sameMatch.map(signature)).size > 1;
    if (solution.unmatched.length) {
      // Retry unmatched natural lines against every affix of the domain (essence, veiled, other influence, legacy).
      const rest = solution.unmatched.map(n => explicitLines[n]).filter(line => line.marker !== 'crafted');
      const restIndexes = solution.unmatched.filter(n => explicitLines[n].marker !== 'crafted');
      const extra = solve(rest, fallbackIdx(), { maxSolutions: 2 }).best;
      solution = { ...solution, mods: [...solution.mods, ...extra.mods.map(row => ({ ...row, lines: row.lines.map(k => restIndexes[k]) }))],
        unmatched: [...solution.unmatched.filter(n => explicitLines[n].marker === 'crafted'), ...extra.unmatched.map(k => restIndexes[k])] };
    }
  }

  // Merged lines (plain copy only; an advanced copy names every mod): the game shows mods with the same stat as one
  // summed line. An unmatched natural line is re-explained together with every line a candidate mod could also
  // touch (other unmatched lines, and lines matched by a natural mod that a hybrid may take over), by the natural
  // base pool and the veiled mods of this item (solveSums). Crafted and fractured lines stay fixed. That is an
  // existence proof of a legal item, not the author's exact grouping.
  const sumIdx = mergeIndexes(poolIdx, veiledIdx);
  const unmarkedEnchants = [];
  if (!exactGrouping && solution.unmatched.length) {
    const eligible = n => explicitLines[n].marker !== 'crafted' && !explicitLines[n].fractured && explicitLines[n].nums.length > 0;
    let resolved = 0, regrouped = 0;
    for (const u of [...solution.unmatched]) {
      if (!solution.unmatched.includes(u) || !eligible(u)) continue;
      const T = new Set([u]), released = new Set();
      let changed = true, tooBig = false;
      while (changed && !tooBig) {
        changed = false;
        const templates = new Set([...T].map(n => explicitLines[n].template));
        const reach = new Set();
        for (const t of templates) for (const id of sumIdx.byTemplate.get(t) ?? []) for (const row of sumIdx.info.get(id)?.lines ?? []) row.templates.forEach(x => reach.add(x));
        for (const [n, line] of explicitLines.entries()) {
          if (T.has(n) || !reach.has(line.template) || !eligible(n)) continue;
          if (solution.unmatched.includes(n)) { T.add(n); changed = true; continue; }
          const r = solution.mods.findIndex(row => row.lines.includes(n));
          if (r < 0 || released.has(r) || !solution.mods[r].lines.every(eligible)) continue;
          released.add(r); solution.mods[r].lines.forEach(k => T.add(k)); changed = true;
        }
        if (T.size > 8) tooBig = true;
      }
      if (tooBig) continue;
      const fixed = solution.mods.filter((_, r) => !released.has(r));
      const groups = new Set(fixed.flatMap(row => row.mod.groups)), sides = { prefix: 0, suffix: 0 };
      for (const row of fixed) if (row.mod.generation_type in sides) sides[row.mod.generation_type]++;
      const found = solveSums(explicitLines, [...T].sort((a, b) => a - b), sumIdx, { groups, sides, cap });
      if (!found) continue;
      const before = solution.unmatched.filter(n => T.has(n)).length;
      resolved += before; regrouped += released.size;
      solution = { ...solution, mods: [...fixed, ...found], unmatched: solution.unmatched.filter(n => !T.has(n)) };
    }
    if (resolved) warnings.push({ code: 'merged_lines_resolved', detail: `${resolved} unmatched line(s) explained as sums of natural-pool or veiled mods (hybrid lines included; ${regrouped} matched mod(s) regrouped); existence of a legal grouping, not the exact one` });
    // A labyrinth enchant written without {enchant} in the explicit block (PoB export of an enchanted item): an
    // unmatched line equal to an enchant of this item class's lab pool, on an item without another enchant.
    if (!parsed.enchants.some(row => !/^Allocates /.test(row.text))) {
      const labIdx = catalogIndex(cat, `lab:${base.domain}:${tagKey}`, () => indexMods(cat, (cat.byDomain.get(base.domain) ?? []).filter(mod => mod.generation_type === 'enchantment' && spawnable(mod))));
      for (const n of solution.unmatched) {
        if (!eligible(n)) continue;
        const hit = solve([explicitLines[n]], labIdx).best.mods[0];
        if (!hit) continue;
        unmarkedEnchants.push({ n, text: explicitLines[n].text, id: hit.mod.id });
        break; // one labyrinth enchant per item
      }
      if (unmarkedEnchants.length) {
        solution = { ...solution, unmatched: solution.unmatched.filter(n => !unmarkedEnchants.some(e => e.n === n)) };
        warnings.push({ code: 'enchant_line_without_marker', detail: `"${unmarkedEnchants[0].text}" read as labyrinth enchant ${unmarkedEnchants[0].id} of this item class (no {enchant} marker in the text)` });
      }
    }
  }

  const mods = solution.mods.map(row => {
    const { mod } = row, crafted = explicitLines[row.lines[0]].marker === 'crafted';
    const modLines = (merged.info.get(mod.id) ?? sumIdx.info.get(mod.id) ?? fallbackIdx().info.get(mod.id)).lines;
    const tier = crafted ? { tier: null, count: null, scope: 'bench' } : tierOf(cat, item, mod, tags);
    const weight = firstWeight(mod.spawn_weights, tags, 0) * firstWeight(mod.generation_weights, tags, 100) / 100;
    return { id: mod.id, name: mod.name || null, kind: crafted ? 'crafted' : 'natural', fractured: row.lines.some(n => explicitLines[n].fractured),
      side: mod.generation_type, type: mod.type, groups: mod.groups, tags: mod.implicit_tags, required_level: mod.required_level,
      tier: tier.tier, tier_count: tier.count, tier_scope: tier.scope, game_tier: row.header?.tier ?? null,
      roll_quality: row.merged ? null : rollQuality(modLines, row.lines, explicitLines), ...(row.merged ? { merged_line: true } : {}), in_base_pool: crafted ? null : poolIds.has(mod.id),
      above_item_level: !crafted && mod.required_level > itemLevel, essence_only: !!mod.is_essence_only, spawn_weight: crafted ? null : weight,
      lines: row.lines.map(n => explicitLines[n].text) };
  });
  const unmatched = solution.unmatched.map(n => ({ text: explicitLines[n].text, marker: explicitLines[n].marker,
    possibly_merged: (merged.byTemplate.get(explicitLines[n].template) ?? affixIndex().byTemplate.get(explicitLines[n].template) ?? []).length > 0 }));
  for (const row of mods) {
    if (row.kind === 'natural' && !row.in_base_pool) warnings.push({ code: 'not_in_base_pool', mod: row.id, detail: 'Matched outside the natural pool of this base/influences (essence, veiled, other influence, Elevated or legacy)' });
    if (row.above_item_level) warnings.push({ code: 'mod_above_item_level', mod: row.id, detail: `requires ilvl ${row.required_level}, item is ${itemLevel}` });
  }
  if (unmatched.some(row => row.possibly_merged)) warnings.push({ code: 'merged_lines_possible', detail: 'A line matches a known mod text but not its range: two mods may be summed into one line. Copy with Ctrl+Alt+C for exact grouping.' });
  if (ambiguous) warnings.push({ code: 'ambiguous_mod_grouping', detail: 'Several mod groupings explain the lines equally well (e.g. hybrid vs two separate mods). Copy with Ctrl+Alt+C for exact grouping.' });

  // Summary.
  const sides = { prefix: 0, suffix: 0 };
  for (const row of mods) if (row.side in sides) sides[row.side]++;
  const natural = mods.filter(row => row.kind === 'natural' && isAffix(cat.mods.get(row.id)));
  const crafted = mods.filter(row => row.kind === 'crafted');
  const open = { prefix: Math.max(0, cap.prefix - sides.prefix), suffix: Math.max(0, cap.suffix - sides.suffix) };
  for (const side of ['prefix', 'suffix']) if (sides[side] > cap[side])
    warnings.push({ code: `too_many_${side}es`, detail: `${sides[side]} ${side}es matched, ${parsed.rarity} ${base.item_class} allows ${cap[side]}: the grouping or the item text is wrong (or an implicit raises the limit)` });
  const qualities = natural.map(row => row.roll_quality).filter(v => v != null);
  const topTier = natural.filter(row => row.tier === 1).length, top2 = natural.filter(row => row.tier != null && row.tier <= 2).length;
  const modifiable = !corrupted && !mirrored;
  const summary = {
    affixes: { ...sides, capacity: cap, open, crafted: crafted.length, fractured: mods.filter(row => row.fractured).length },
    natural_t1: topTier, natural_t1_t2: top2, natural_count: natural.length,
    average_roll_quality: qualities.length ? Math.round(1000 * qualities.reduce((a, b) => a + b, 0) / qualities.length) / 1000 : null,
    modifiable, bench_craft_possible: modifiable && (crafted.length > 0 || open.prefix + open.suffix > 0),
    text: `${natural.length} natural mod(s): ${topTier} T1, ${top2} T1-T2; avg roll ${qualities.length ? Math.round(100 * qualities.reduce((a, b) => a + b, 0) / qualities.length) + '%' : 'n/a'}; `
      + `open ${open.prefix}P/${open.suffix}S; ${crafted.length} crafted; ${corrupted ? 'corrupted' : mirrored ? 'mirrored' : 'modifiable'}`,
  };

  // Market: no offline rare prices; give filters for a manual comparable-listing search.
  const allLines = [...parsed.implicits.map(row => row.text), ...parsed.mods.map(row => row.text)];
  const pseudo = pseudoTotals(allLines);
  const floor90 = value => Math.floor(value * 0.9);
  const pseudoFilters = [['total_life_with_strength', '+# total maximum Life'], ['total_elemental_resistance', '+#% total Elemental Resistance'],
    ['total_resistance', '+#% total Resistance'], ['energy_shield', '+# total maximum Energy Shield'], ['movement_speed', '#% increased Movement Speed']]
    .filter(([key]) => pseudo[key] > 0).map(([key, label]) => ({ filter: `(pseudo) ${label}`, min: floor90(pseudo[key]), item_value: pseudo[key] }));
  const modFilters = mods.filter(row => row.kind === 'natural' && (row.tier ?? 99) <= 3).flatMap(row => row.lines.map(text => {
    const nums = numbers(text);
    return { filter: `(explicit) ${text.replace(NUM, '#')}`, min: nums.length ? floor90(Math.min(...nums.map(Math.abs))) : null, item_value: nums.length === 1 ? nums[0] : nums };
  }));
  const market = {
    offline_price_available: false,
    reason: 'Local price snapshots (poe.ninja) cover uniques/currency/gems, not rare items; a rare is worth what comparable listings ask.',
    trade_search: { base_type: base.name, item_level_min: parsed.item_level, influences: item.influences, corrupted, filters: [...pseudoFilters, ...modFilters],
      note: 'Manual search suggestion: minimums are 90% of this item\'s values; drop the weakest filters until 5-20 listings remain and read the lowest asking prices. Not run; no network.' },
  };

  // Legality inputs (item-legality.mjs): source of each implicit and enchant line, class of each unmatched line.
  const corruptedCount = implicits.filter(row => row.generation_type === 'corrupted').length;
  const IMPOSSIBLE_HERE = /^(corrupted_implicit_without_corrupted_flag|unique_modifier_on_rare|implicit_of_other_base|eldritch_implicit_without_item_flag):/;
  const baseImplicitReplaced = base.implicits.length > 0 && !stagedMods.some(row => base.implicits.includes(row.mod.id)) && !remaining.length
    && !corrupted && !eldritch && !parsed.flags.includes('Synthesised Item');
  const legalityImplicits = stagedMods.map((row, k) => {
    const shown = { ...implicits[k], eldritch_line_flag: row.lines.some(n => implicitLines[n].eldritch_flag) };
    const c = classifyImplicit(cat, { base, tags, flags: parsed.flags, row: shown, corruptedCount });
    const legacy = row.lines.map(legacyBaseImplicit).find(Boolean);
    // The only 3.30 source of this text on this item is its base implicit, and the value is outside its range.
    if (legacy && IMPOSSIBLE_HERE.test(c.reason ?? '')) return { id: shown.id, source: 'legacy_base_implicit_range', availability: 'unavailable_in_league', reason: `legacy_base_implicit_range:${legacy}`, lines: shown.lines };
    // The base implicit is gone and a unique/other-base line stands in its place, on a rare that nothing in 3.30
    // lets change implicits (not Corrupted, not Eldritch, not Synthesised): the base implicit of an older patch
    // (e.g. Apothecary's Gloves "increased Damage over Time" became "Damage over Time Multiplier" in 3.30).
    if (baseImplicitReplaced && /^(unique_modifier_on_rare|implicit_of_other_base):/.test(c.reason ?? ''))
      return { id: shown.id, source: 'base_implicit_replaced', availability: 'unavailable_in_league', reason: `base_implicit_replaced:${base.implicits.join('+')}`, lines: shown.lines };
    return { id: shown.id, ...c, lines: shown.lines };
  });
  const lineClass = (line, known) => {
    const kinds = templateKinds(cat).get(line.template);
    return known ? 'merged_or_out_of_range' : !kinds ? 'text_not_in_3_30' : kinds.has('affix') ? 'merged_or_out_of_range' : kinds.has('unique') ? 'unique_modifier_text' : 'other_source_text';
  };
  // Enchant block: labyrinth enchants, Heist enchants, Harvest alternate quality (two-line) and Talisman enchant mods,
  // solved together. A labyrinth enchant counts only from this item class's pool (RePoE 3.30.0.4 spawn weights on
  // the base tags); one from another class's pool cannot exist on this item, and one with zero weight everywhere
  // is a source the 3.30 data does not date (unknown).
  const enchantIdx = catalogIndex(cat, `enchant:${base.domain}`, () => indexMods(cat, (cat.byDomain.get(base.domain) ?? [])
    .filter(mod => /enchantment/.test(mod.generation_type) || /EnchantmentHeist|^HarvestAlternate|^TalismanEnchant/.test(mod.id))));
  const labOk = id => { const mod = cat.mods.get(id); return mod?.generation_type !== 'enchantment' || spawnable(mod); };
  const enchantLines = parsed.enchants.map(row => ({ text: row.text, template: template(row.text), nums: numbers(row.text), marker: 'enchant' }));
  const enchantRows = enchantLines.map((line, n) => ({ n, line })).filter(({ line }) => !/^Allocates /.test(line.text));
  const enchantSolution = solve(enchantRows.map(row => row.line), enchantIdx, { allowed: labOk }).best;
  const outOfClass = enchantSolution.unmatched.length ? solve(enchantSolution.unmatched.map(k => enchantRows[k].line), enchantIdx).best : { mods: [], unmatched: [] };
  const outOfClassRow = k => outOfClass.mods.find(row => row.lines.includes(enchantSolution.unmatched.indexOf(k)) && row.mod.generation_type === 'enchantment');
  const legalityEnchants = [
    ...enchantLines.filter(line => /^Allocates /.test(line.text)).map(line => ({ text: line.text, source: 'anoint', availability: 'available', reason: null })),
    ...enchantSolution.mods.map(({ mod, lines }) => {
      const text = lines.map(k => enchantRows[k].line.text).join(' | ');
      if (mod.generation_type === 'enchantment') return { text, id: mod.id, source: 'labyrinth_enchant', availability: 'available', reason: null };
      const source = /EnchantmentHeist/.test(mod.id) ? 'heist_enchant' : /^HarvestAlternate/.test(mod.id) ? 'harvest_alternate_quality' : /^TalismanEnchant/.test(mod.id) ? 'talisman_enchant' : mod.generation_type;
      const v = specialSourceVerdict(source, { modId: mod.id, itemClass: base.item_class, baseName: base.name });
      return { text, id: mod.id, source, availability: v.availability, reason: v.reason };
    }),
    ...enchantSolution.unmatched.map(k => {
      const text = enchantRows[k].line.text, row = outOfClassRow(k);
      if (row && row.mod.spawn_weights.some(w => w.weight > 0))
        return { text, id: row.mod.id, source: 'labyrinth_enchant', availability: 'unavailable_in_league', reason: `labyrinth_enchant_wrong_item_class:${row.mod.id}` };
      if (row) return { text, id: row.mod.id, source: 'labyrinth_enchant', availability: 'unknown', reason: `labyrinth_enchant_zero_weight_3_30:${row.mod.id}` };
      return { text, source: null, availability: 'unknown', reason: `unmatched_enchant:${lineClass(enchantRows[k].line, false)}` };
    }),
    ...unmarkedEnchants.map(e => ({ text: e.text, id: e.id, source: 'labyrinth_enchant', availability: 'available', reason: null, unmarked: true }))];
  const legality = { tags: [...tags].sort(), implicits: legalityImplicits,
    unmatched_implicits: remaining.map(n => ({ text: implicitLines[n].text, legacy_base_implicit: legacyBaseImplicit(n), class: lineClass(implicitLines[n], false) })),
    enchants: legalityEnchants,
    unmatched_mods: solution.unmatched.map((n, k) => {
      const line = explicitLines[n], unscaled = !scaled && !(parsed.catalyst_quality > 0 && !parsed.catalyst);
      const legacy = unscaled && line.marker !== 'crafted' ? legacyExplicitGroup(cat, line) : null;
      return { text: line.text, class: lineClass(line, unmatched[k].possibly_merged), ...(legacy ? { legacy_explicit_range: legacy } : {}) };
    }) };

  // PoB text (normalized) for --check and item check.
  const header = [`Rarity: ${parsed.rarity.toUpperCase()}`];
  if (parsed.rarity === 'rare') header.push(/^[\x20-\x7e]+$/.test(parsed.name ?? '') ? parsed.name : 'Appraised Rare');
  header.push(base.name);
  if (parsed.sockets) header.push(`Sockets: ${parsed.sockets}`);
  if (parsed.item_level != null) header.push(`Item Level: ${parsed.item_level}`);
  if (parsed.quality) header.push(`Quality: ${parsed.quality}`);
  for (const influence of item.influences) header.push(`${influence} Item`);
  if (parsed.flags.includes('Synthesised Item')) header.push('Synthesised Item');
  if (parsed.flags.includes('Fractured Item')) header.push('Fractured Item');
  const body = [...parsed.enchants.map(row => `{enchant}${row.text}`), `Implicits: ${parsed.implicits.length}`, ...parsed.implicits.map(row => row.text),
    ...parsed.mods.map(row => (row.marker === 'crafted' ? '{crafted}' : row.marker === 'fractured' ? '{fractured}' : '') + row.text)];
  if (corrupted) body.push('Corrupted');
  const pobText = [...header, ...body].join('\n');

  return {
    game: 'poe1', patch: '3.30', source_format: parsed.format, advanced_copy: parsed.advanced,
    item: { name: parsed.name, base: base.name, base_id: base.id, item_class: base.item_class, rarity: parsed.rarity, item_level: parsed.item_level, quality: parsed.quality,
      sockets: parsed.sockets, influences: item.influences, flags: parsed.flags, default_slot: SLOT_BY_CLASS[base.item_class] ?? null },
    implicits, unmatched_implicits: unmatchedImplicits, enchants: [...parsed.enchants.map(row => row.text), ...unmarkedEnchants.map(e => e.text)],
    mods, unmatched_mods: unmatched, legality, summary, pseudo, market, warnings,
    pob_text: pobText, game_tested: false, scope: SCOPE,
  };
}

// ---------- CLI
function readInput(options) {
  if (options.text) return options.text;
  if (!options.file) throw new Error('item appraise needs --file <item.txt> (use "-" for stdin) or --text "<item text>"');
  return options.file === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(path.resolve(options.file), 'utf8');
}
export function appraiseCommand(args) {
  const { positional, options } = flags(args, ['file', 'text', 'check', 'slot', 'scenario', 'out'], ['brief']);
  if (positional.length) throw new Error(`Unexpected argument: ${positional[0]}`);
  const result = appraiseItem(readInput(options));
  if (options.check && result.rarity !== 'unique') {
    const slot = options.slot ?? result.item.default_slot;
    if (!slot) throw new Error(`No default slot for ${result.item.item_class}; pass --slot`);
    result.build_value = checkItem({ build: options.check, slot, text: result.pob_text, scenario: options.scenario ?? 'imported' });
    if (/^Ring/.test(slot) && !options.slot) result.build_value.note = 'Compared against Ring 1; run again with --slot "Ring 2" for the other ring.';
  }
  if (options.brief && result.mods) {
    for (const row of result.mods) { delete row.groups; delete row.tags; delete row.spawn_weight; }
    delete result.pob_text;
  }
  if (options.out) atomicJson(path.resolve(options.out), result);
  return result;
}
export const appraiseHelp = {
  'item appraise --file <item.txt|-> | --text "<item>" [--check build.xml] [--slot Slot] [--scenario S] [--brief] [--out f.json]':
    'Rare/magic item appraisal from game Ctrl+C / Ctrl+Alt+C or PoB text: mods matched to RePoE (tier on base+ilvl, roll quality, prefix/suffix, open affixes, crafted/fractured), pseudo totals, manual trade-search filters (no offline rare prices); --check equips it in PoB and reports key stat deltas vs the current item',
};
