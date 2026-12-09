// Item legality report (SYSTEM-ROADMAP item 1): counts why delivered items are not structurally proven, per cause
// class, from a scoreboard or delivery directory, without manual counting. Pure part: summarizeItemLegality over
// feasibility reports; IO part: deliveredXmlFiles + itemLegalityReport (re-inspects the delivered XML with the
// current code; no PoB run, no network).
import fs from 'node:fs';
import path from 'node:path';
import { inspectFeasibility, rareLegality } from './build-feasibility.mjs';
import { isRareText, rareAcquisition } from './design-acquisition.mjs';
import { decodeBuild } from './pob.mjs';
import { flags, atomicJson } from './workspace.mjs';

const DETAILED = new Set(['unmatched_explicit', 'unmatched_implicit', 'unmatched_enchant', 'implicit_source_unverified_3_30', 'enchant_source_unverified_3_30', 'base_not_released']);
// "unmatched_explicit:text_not_in_3_30" keeps its sub-class; "not_in_base_pool:IncreasedMana2" groups by prefix.
export function reasonClass(reason) {
  const parts = String(reason).split(':');
  if (/^appraise_failed/.test(parts[0])) return 'appraise_failed';
  return DETAILED.has(parts[0]) && parts[1] ? `${parts[0]}:${parts[1]}` : parts[0];
}
const STATUSES = ['pass', 'unknown', 'unavailable_in_league', 'fail'];
const count = () => Object.fromEntries(STATUSES.map(s => [s, 0]));

// reports: [{ task, feasibility }] (feasibility = build-feasibility report). Rare = items with an acquisition record.
export function summarizeItemLegality(reports) {
  const rare = count(), causes = {}, tasks = [], reasons = {};
  for (const { task, feasibility } of reports) {
    const row = { task, rare: count(), items_status: null };
    for (const item of feasibility?.items ?? []) {
      if (!item.acquisition) continue;
      const status = item.legality_status ?? item.status;
      rare[status] = (rare[status] ?? 0) + 1; row.rare[status] = (row.rare[status] ?? 0) + 1;
      if (status === 'pass') continue;
      const classes = [...new Set((item.reasons ?? []).map(reasonClass))];
      for (const c of classes) {
        causes[c] ??= { items: 0, sole: 0, statuses: count() };
        causes[c].items++; causes[c].statuses[status]++;
        if (classes.length === 1) causes[c].sole++;
      }
      for (const r of item.reasons ?? []) reasons[r] = (reasons[r] ?? 0) + 1;
    }
    row.items_status = feasibility?.items?.some(i => i.status === 'fail') ? 'fail' : feasibility?.items?.some(i => i.status === 'unknown') ? 'unknown' : 'pass';
    tasks.push(row);
  }
  const sorted = obj => Object.fromEntries(Object.entries(obj).sort((a, b) => (b[1].items ?? b[1]) - (a[1].items ?? a[1]) || (a[0] < b[0] ? -1 : 1)));
  return { schema: 'poe-item-legality-report/1', rare_items: Object.values(rare).reduce((a, b) => a + b, 0), rare, tasks_items_status: count_by(tasks.map(t => t.items_status)),
    causes: sorted(causes), reasons: sorted(reasons), tasks,
    note: 'Cause classes overlap (an item counts once per class); "sole" = the only class of that item. unavailable_in_league is a failure for the delivery gate.' };
}
// Every item set of a build XML. The active set (PoB's activeItemSet, else the first) is what replay, PoB and the
// delivery gate judge; the other sets travel inside the same XML and a user can switch to them, so their rares
// are checked too, but apart: they never change the active verdict. Items in no set are listed as unreferenced.
// Returns { sets, active, inactive: [{set, title, slot, item_id, status, reasons}], unreferenced: [...] }.
const asArray = v => (v == null ? [] : Array.isArray(v) ? v : [v]);
export function itemSetInventory(xml, { legalityOf = (text, slot) => rareLegality(text, rareAcquisition(text, { slot })) } = {}) {
  const { root } = decodeBuild(xml);
  const items = new Map(asArray(root.Items?.Item).map(i => [String(i.id), typeof i === 'string' ? i : (i.text ?? '')]));
  const sets = asArray(root.Items?.ItemSet);
  const active = sets.find(s => String(s.id) === String(root.Items?.activeItemSet)) ?? sets[0] ?? null;
  const slotsOf = set => asArray(set?.Slot ?? (set === active ? root.Items?.Slot : null)).filter(s => s.itemId && s.itemId !== '0' && items.has(String(s.itemId)));
  const activeIds = new Set(slotsOf(active).map(s => String(s.itemId))), activeTexts = new Set([...activeIds].map(id => items.get(id)));
  const judge = (text, slot) => { const l = legalityOf(text, slot); return { status: l?.status ?? 'unknown', reasons: l?.reasons ?? ['legality_unavailable'] }; };
  const inactive = [], seen = new Set();
  for (const set of sets) {
    if (set === active) continue;
    for (const s of slotsOf(set)) {
      const id = String(s.itemId), text = items.get(id);
      // A copy of an active-set item (same id or same text) is already judged with the active set.
      if (activeIds.has(id) || activeTexts.has(text) || !isRareText(text) || seen.has(id)) continue;
      seen.add(id);
      inactive.push({ set: String(set.id), title: set.title ?? null, slot: s.name, item_id: id, ...judge(text, s.name) });
    }
  }
  const referenced = new Set(sets.flatMap(set => slotsOf(set).map(s => String(s.itemId))));
  for (const socket of asArray(root.Tree?.Spec).flatMap(spec => asArray(spec.Socket))) referenced.add(String(socket.itemId));
  const unreferenced = [...items].filter(([id, text]) => !referenced.has(id) && isRareText(text)).map(([id, text]) => ({ item_id: id, ...judge(text, null) }));
  return { sets: sets.length, active: active ? String(active.id) : null, inactive, unreferenced };
}
// Summary of the non-active rares of many tasks: [{ task, inventory }] -> counts and cause classes.
export function summarizeInactiveSets(rows) {
  const rare = count(), unreferenced = count(), causes = {};
  let tasksWith = 0, inactiveSets = 0;
  for (const { inventory } of rows) {
    if (!inventory) continue;
    inactiveSets += Math.max(0, inventory.sets - 1);
    if (inventory.inactive.length) tasksWith++;
    for (const item of inventory.inactive) {
      rare[item.status] = (rare[item.status] ?? 0) + 1;
      if (item.status === 'pass') continue;
      for (const c of new Set((item.reasons ?? []).map(reasonClass))) { causes[c] ??= { items: 0, statuses: count() }; causes[c].items++; causes[c].statuses[item.status]++; }
    }
    for (const item of inventory.unreferenced) unreferenced[item.status] = (unreferenced[item.status] ?? 0) + 1;
  }
  return { inactive_item_sets: inactiveSets, tasks_with_inactive_rares: tasksWith, inactive_rare_items: Object.values(rare).reduce((a, b) => a + b, 0), inactive_rare: rare,
    inactive_causes: Object.fromEntries(Object.entries(causes).sort((a, b) => b[1].items - a[1].items || (a[0] < b[0] ? -1 : 1))),
    unreferenced_rare_items: Object.values(unreferenced).reduce((a, b) => a + b, 0), unreferenced_rare: unreferenced,
    note: 'Rares of non-active item sets (not already in the active set) and rares in no set. PoB, replay and the delivery gate use the active set only, so these counts never change the active verdict; they show what a user switching sets would hold.' };
}

function count_by(list) { const out = {}; for (const x of list) out[x] = (out[x] ?? 0) + 1; return out; }

// Delivered build XML of each task: <dir>/tasks/<task>/prototype.xml (scoreboard) or <dir>/<task>/imported.xml
// (delivery), else <dir>/<task>/prototype.xml.
export function deliveredXmlFiles(dir) {
  const root = fs.existsSync(path.join(dir, 'tasks')) ? path.join(dir, 'tasks') : dir;
  return fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => {
    const file = ['imported.xml', 'prototype.xml'].map(f => path.join(root, d.name, f)).find(f => fs.existsSync(f));
    return file ? { task: d.name, file } : null;
  }).filter(Boolean).sort((a, b) => (a.task < b.task ? -1 : 1));
}

export function itemLegalityReport(dir, { inspect = inspectFeasibility, inventory = itemSetInventory } = {}) {
  const files = deliveredXmlFiles(dir);
  if (!files.length) throw new Error(`No delivered XML under ${dir} (expected tasks/<task>/prototype.xml or <task>/imported.xml)`);
  const reports = files.map(({ task, file }) => {
    const xml = fs.readFileSync(file, 'utf8');
    let row;
    try { row = { task, feasibility: inspect(xml) }; } catch (e) { row = { task, feasibility: null, error: String(e.message).slice(0, 200) }; }
    try { row.inventory = inventory(xml); } catch (e) { row.inventory = null; row.inventory_error = String(e.message).slice(0, 200); }
    return row;
  });
  const summary = summarizeItemLegality(reports);
  for (const t of summary.tasks) {
    const inv = reports.find(r => r.task === t.task)?.inventory;
    if (inv) t.item_sets = { sets: inv.sets, active: inv.active, inactive: inv.inactive, unreferenced: inv.unreferenced };
  }
  const errors = reports.filter(r => r.error || r.inventory_error).map(r => ({ task: r.task, ...(r.error ? { error: r.error } : {}), ...(r.inventory_error ? { inventory_error: r.inventory_error } : {}) }));
  return { ...summary, item_sets: summarizeInactiveSets(reports), source: { directory: path.basename(dir), tasks: files.length }, ...(errors.length ? { errors } : {}) };
}

// CLI: item legality <dir> [--view full] [--out f.json]. Default view: counts and cause classes; full adds reasons
// and per-task rows.
export function itemLegalityCommand(args) {
  const { positional, options } = flags(args, ['view', 'out'], []);
  if (positional.length !== 1) throw new Error('Usage: item legality <scoreboard or delivery dir> [--view full] [--out f.json]');
  const report = itemLegalityReport(path.resolve(positional[0]));
  if (options.out) atomicJson(path.resolve(options.out), report);
  if (options.view === 'full') return report;
  const { reasons, tasks, ...brief } = report;
  return brief;
}
export const itemLegalityHelp = {
  'item legality <scoreboard|delivery dir> [--view full] [--out f.json]': 'Re-inspects delivered build XML (tasks/*/prototype.xml or */imported.xml) with the current legality code and counts rare items by status (pass/unknown/unavailable_in_league/fail) and cause class for the active item set; item_sets counts rares of the other item sets and of no set apart (never part of the active verdict); no PoB run, no network',
};
