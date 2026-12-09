// Item legality report (SYSTEM-ROADMAP item 1): counts why delivered items are not structurally proven, per cause
// class, from a scoreboard or delivery directory, without manual counting. Pure part: summarizeItemLegality over
// feasibility reports; IO part: deliveredXmlFiles + itemLegalityReport (re-inspects the delivered XML with the
// current code; no PoB run, no network).
import fs from 'node:fs';
import path from 'node:path';
import { inspectFeasibility } from './build-feasibility.mjs';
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

export function itemLegalityReport(dir, { inspect = inspectFeasibility } = {}) {
  const files = deliveredXmlFiles(dir);
  if (!files.length) throw new Error(`No delivered XML under ${dir} (expected tasks/<task>/prototype.xml or <task>/imported.xml)`);
  const reports = files.map(({ task, file }) => {
    try { return { task, feasibility: inspect(fs.readFileSync(file, 'utf8')) }; } catch (e) { return { task, feasibility: null, error: String(e.message).slice(0, 200) }; }
  });
  const summary = summarizeItemLegality(reports);
  const errors = reports.filter(r => r.error).map(r => ({ task: r.task, error: r.error }));
  return { ...summary, source: { directory: path.basename(dir), tasks: files.length }, ...(errors.length ? { errors } : {}) };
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
  'item legality <scoreboard|delivery dir> [--view full] [--out f.json]': 'Re-inspects delivered build XML (tasks/*/prototype.xml or */imported.xml) with the current legality code and counts rare items by status (pass/unknown/unavailable_in_league/fail) and cause class; no PoB run, no network',
};
