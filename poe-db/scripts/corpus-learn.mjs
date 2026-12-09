// Learning from the corpus by local code (3A.2-3A.4): ablate every corpus build with PoB, then count how often each
// kind of component is core / major / minor / negligible. The result is (1) an empirical tier model used as a
// benchmark baseline and (2) "build basics" statistics: which supports, uniques, node types and assumptions tend to
// carry builds. Counts are evidence for hypotheses, not principles: popularity and frequency do not prove causality,
// and the corpus is small and partly migrated from 3.29.
import fs from 'node:fs';
import path from 'node:path';
import { readJson, atomicJson, flags } from './workspace.mjs';
import { analyzeAblation } from './analysis-ablation.mjs';
import { corpusDirectory } from './corpus.mjs';
import { cardDirectory } from './build-card.mjs';
import { predictContextualTier } from './contextual-tier.mjs';
import { ablationBudget, mapLimit, runJob } from './learning-jobs.mjs';

export const ablationDirectory = () => path.join(corpusDirectory(), 'ablation');
const tiers = ['core', 'major', 'minor', 'negligible', 'removal_improves'];
const finite = v => typeof v === 'number' && Number.isFinite(v);

// Feature keys of one component, most specific first; shared by training rows and benchmark components.
export function componentKeys(c) {
  const t = c.target ?? {};
  const name = String(c.label ?? '').replace(/ \((?:[^()]*)\)$/, '');
  if (c.kind === 'supports') return [`support:${c.label}`, 'supports'];
  if (c.kind === 'skills') {
    const gems = String(c.label ?? '').replace(/^[^:]*: /, '').replace(/ \[[^\]]*\]$/, '').split(' + ').map(s => s.trim()).filter(Boolean);
    return [`skill:${gems.join('+')}`, ...(gems[0] ? [`skill_first:${gems[0]}`] : []), 'skills'];
  }
  if (c.kind === 'items') {
    const slot = String(t.slot ?? '').replace(/ \d+$/, '').replace(/^Jewel \d+$/, 'Jewel');
    const rarity = String(t.rarity ?? '').toUpperCase();
    return [...(rarity === 'UNIQUE' ? [`unique:${name}`] : []), `item:${slot}:${rarity}`, `item:${slot}`, 'items'];
  }
  if (c.kind === 'tree') return [`node:${name}`, `tree:${t.ascendancy ? 'ascendancy_' : ''}${t.type ?? 'node'}`, 'tree'];
  if (c.kind === 'config') return [`config:${t.key}`, 'config'];
  return [c.kind ?? 'unknown'];
}

// rows: [{build, kind, label, target, tier, offense_loss_pct, defense_loss_pct}]
export function trainTierModel(rows, { minSupport = 3 } = {}) {
  const stats = new Map();
  for (const r of rows) {
    if (!tiers.includes(r.tier)) continue;
    for (const k of componentKeys(r)) {
      const s = stats.get(k) ?? { n: 0, builds: new Set(), tiers: {}, offense: [], defense: [] };
      s.n++; s.builds.add(r.build); s.tiers[r.tier] = (s.tiers[r.tier] ?? 0) + 1;
      if (finite(r.offense_loss_pct)) s.offense.push(r.offense_loss_pct);
      if (finite(r.defense_loss_pct)) s.defense.push(r.defense_loss_pct);
      stats.set(k, s);
    }
  }
  const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return Math.round(s[Math.floor(s.length / 2)] * 100) / 100; };
  const keys = Object.fromEntries([...stats].map(([k, s]) => [k, { n: s.n, builds: s.builds.size, tiers: s.tiers, mode: Object.entries(s.tiers).sort((a, b) => b[1] - a[1] || tiers.indexOf(a[0]) - tiers.indexOf(b[0]))[0][0],
    median_dps_loss_pct: median(s.offense), median_defense_loss_pct: median(s.defense) }]));
  return { kind: 'tier_model', min_support: minSupport, rows: rows.length, builds: new Set(rows.map(r => r.build)).size, keys };
}
// Most specific key with enough support (and seen in >= 2 builds for specific keys) decides; backoff to the kind.
export function predictTier(model, c) {
  if(model.kind==='contextual_tier_v1')return predictContextualTier(model,c);
  if(model.kind!=null&&model.kind!=='tier_model')throw new Error(`Unsupported tier model kind: ${model.kind}`);
  const keys = componentKeys(c);
  for (const [i, k] of keys.entries()) {
    const s = model.keys[k];
    if (!s) continue;
    const last = i === keys.length - 1;
    if (last || (s.n >= model.min_support && s.builds >= 2)) return { tier: s.mode, key: k, n: s.n };
  }
  return { tier: 'minor', key: null, n: 0 };
}

// Quality filter for training (default on; --all disables): drop low-level builds (< 80: leveling/drafts), builds without
// an ascendancy (mercenary or unfinished trees) and structural duplicates (same signature: the highest level, then a
// build not migrated by this project, then an author 3.30 build, then the file name is kept). Cards are matched to XML/ablation files by identity.file.
export function readCards(directory = cardDirectory()) {
  if (!fs.existsSync(directory)) return [];
  return fs.readdirSync(directory).filter(f => f.endsWith('.json')).sort().map(f => ({ ...readJson(path.join(directory, f)), _card: f }));
}
// Held-out reservations are permanent, including aliases imported after the split.
// Keep source cards/ablations on disk, but never expose their hashes or families to training.
export function trainingSplit(cards, reserved) {
  const hashes=new Set(reserved.map(c=>c.identity?.pob_sha256).filter(Boolean));
  const signatures=new Set(reserved.map(c=>c.signature).filter(Boolean));
  const keep=[],excluded=[];
  for(const c of cards){
    const reasons=[];
    if(c.identity?.held_out)reasons.push('held_out_marker');
    if(c.identity?.pob_sha256&&hashes.has(c.identity.pob_sha256))reasons.push('held_out_hash');
    if(c.signature&&signatures.has(c.signature))reasons.push('held_out_family');
    (reasons.length?excluded:keep).push(reasons.length?{card:c._card??null,file:c.identity?.file??null,sha256:c.identity?.pob_sha256??null,signature:c.signature??null,reasons}:c);
  }
  return {keep,excluded};
}
export function readTrainingCards(directory=cardDirectory()) {
  return trainingSplit(readCards(directory),readCards(path.join(path.dirname(directory),'corpus/heldout/cards'))).keep;
}
const stem = f => String(f ?? '').replace(/\.(xml|json)$/i, '');
const cardStem = c => stem(c.identity?.file ?? c._card);
export function qualityFilter(cards, { minLevel = 80, allowSimilar = false } = {}) {
  const excluded = [], passing = [];
  const row = (c, reasons) => ({ file: cardStem(c), card: c._card ?? null, level: c.identity?.level ?? null, ascendancy: c.features?.ascendancy ?? null, main_skill: c.features?.main_skill ?? null, reasons });
  for (const c of cards) {
    const level = c.identity?.level ?? null, ascendancy = c.features?.ascendancy ?? c.identity?.ascendancy ?? null, reasons = [];
    if (!(typeof level === 'number' && level >= minLevel)) reasons.push(`level ${level ?? 'unknown'} < ${minLevel}`);
    if (!ascendancy || ascendancy === 'None') reasons.push('no ascendancy');
    if (reasons.length) excluded.push(row(c, reasons)); else passing.push(c);
  }
  const native = c => (c.identity?.origin?.migration ? 0 : 2) + ((c.identity?.origin?.origin_patch ?? c.identity?.patch) === '3.30' ? 1 : 0);
  const rank = (a, b) => (b.identity.level - a.identity.level) || (native(b) - native(a)) || cardStem(a).localeCompare(cardStem(b));
  const bySig = new Map();
  for (const c of passing) { const k = allowSimilar?(c.identity?.pob_sha256??cardStem(c)):(c.signature ?? cardStem(c)); if (!bySig.has(k)) bySig.set(k, []); bySig.get(k).push(c); }
  const kept = [];
  for (const group of bySig.values()) {
    const [best, ...rest] = group.sort(rank);
    kept.push(best);
    for (const c of rest) excluded.push(row(c, [`duplicate ${allowSimilar?'XML':'signature'} of ${cardStem(best)}`]));
  }
  return { min_level: minLevel, cards: cards.length, kept: kept.length, keep: new Set(kept.map(cardStem)), excluded: excluded.sort((a, b) => a.file.localeCompare(b.file)) };
}
export const filterReport = q => ({ min_level: q.min_level, cards: q.cards, kept: q.kept, excluded: q.excluded.length, excluded_builds: q.excluded });

// keep: Set of corpus file stems (XML name without extension) to train on; null = every stored ablation.
export function loadAblationRows({ directory = ablationDirectory(), excludeSha = null, keep = null } = {}) {
  if (!fs.existsSync(directory)) return [];
  const rows = [];
  for (const f of fs.readdirSync(directory).filter(f => f.endsWith('.json')).sort()) {
    if (keep && !keep.has(stem(f))) continue;
    const r = readJson(path.join(directory, f));
    const sha = r.contract?.input_sha256 ?? null;
    if (excludeSha && sha === excludeSha) continue;
    for (const x of r.rows ?? []) if (!x.error) rows.push({ build: sha ?? f, kind: x.kind, label: x.label, target: x.target, tier: x.tier, offense_loss_pct: x.offense_loss_pct, defense_loss_pct: x.defense_loss_pct });
  }
  return rows;
}

// Default training rows: stored ablations of the builds that pass the quality filter.
export function qualityAblationRows({ cards = cardDirectory(), minLevel = 80, ...options } = {}) { return loadAblationRows({ ...options, keep: qualityFilter(readTrainingCards(cards), { minLevel }).keep }); }

// Ablate every corpus XML that has no stored ablation yet (resumable; PoB does the work). Without all=true only builds
// whose card passes the quality filter are ablated (an XML without a card is skipped: nothing to judge it by).
// builds > 1: that many builds in flight, each in its own process (job(spec) -> report); returns a Promise then.
// The set of ablated files and their reports are the same as with builds = 1; only the order of work differs.
export function ablateCorpus({ limit = null, concurrency, scenario = 'sustained', all = false, minLevel = 80, cards = cardDirectory(), directory = corpusDirectory(), analyze = analyzeAblation, builds = 1, job = runJob } = {}) {
  const xmlDir = path.join(directory, 'xml');
  const out = path.join(directory, 'ablation');
  const cardList = all ? [] : readTrainingCards(cards);
  const quality = all ? null : qualityFilter(cardList, { minLevel });
  const withCard = new Set(cardList.map(cardStem)), withoutCard = [];
  fs.mkdirSync(out, { recursive: true });
  const files = fs.existsSync(xmlDir) ? fs.readdirSync(xmlDir).filter(f => f.endsWith('.xml')).sort() : [];
  const done = [], failed = [], skipped = [], todo = [];
  for (const f of files) {
    const target = path.join(out, f.replace(/\.xml$/, '.json'));
    if (quality && !quality.keep.has(stem(f))) { if (!withCard.has(stem(f))) withoutCard.push({ file: stem(f), reasons: ['no card'] }); continue; }
    if (fs.existsSync(target)) { skipped.push(f); continue; }
    todo.push({ f, target });
  }
  const save = ({ f, target }, r) => { atomicJson(target, { ...r, rows: r.rows.map(({ deltas, ...x }) => x) }); return { file: f, components: r.rows.length, core: r.summary.core.length }; };
  const args = f => ({ file: path.join(xmlDir, f), scenario, ...(concurrency ? { concurrency } : {}) });
  const finish = () => ({ ablated: done.length, already: skipped.length, failed, done, quality_filter: quality ? filterReport({ ...quality, excluded: [...quality.excluded, ...withoutCard] }) : 'off (--all)', ...(builds > 1 ? { builds_in_flight: builds } : {}) });
  if (builds <= 1) {
    for (const t of todo) {
      if (limit != null && done.length >= limit) break;
      try { done.push(save(t, analyze(args(t.f)))); } catch (e) { failed.push({ file: t.f, error: e.message.slice(0, 300) }); }
    }
    return finish();
  }
  // Parallel: the first `limit` pending files (a failure does not pull in a replacement, unlike the serial loop).
  const chosen = limit != null ? todo.slice(0, limit) : todo;
  return mapLimit(chosen, builds, async t => { try { return { ok: save(t, await job({ type: 'ablation', args: args(t.f) })) }; } catch (e) { return { fail: { file: t.f, error: e.message.slice(0, 300) } }; } })
    .then(rows => { for (const r of rows) r.ok ? done.push(r.ok) : failed.push(r.fail); return finish(); });
}

// "Build basics": statistics a model or person can read without rerunning anything.
export function corpusInsights(model, { minBuilds = 2, top = 15 } = {}) {
  if(model.kind==='contextual_tier_v1')return {builds:model.builds,components:model.rows,model_kind:model.kind,task:model.task,weighting:model.weighting,by_kind:Object.fromEntries(['supports','skills','items','tree','config'].filter(k=>model.keys[k]).map(k=>[k,{n:model.keys[k].n,probabilities:Object.fromEntries(['core','major','minor','negligible','removal_improves'].map((t,i)=>[t,model.keys[k].counts[i]/model.keys[k].mass]))}])),caveat:'Removal evidence only. Unmeasured utility is unknown; these probabilities do not predict the gain of adding or replacing a component.'};
  const entries = Object.entries(model.keys);
  const share = (s, t) => (s.tiers[t] ?? 0) / s.n;
  const pick = (prefix, sort, filter = () => true) => entries.filter(([k, s]) => k.startsWith(prefix) && s.builds >= minBuilds && filter(s, k)).sort(sort).slice(0, top)
    .map(([k, s]) => ({ key: k, n: s.n, builds: s.builds, core_or_major: Math.round((share(s, 'core') + share(s, 'major')) * 100) / 100, tiers: s.tiers, median_dps_loss_pct: s.median_dps_loss_pct, median_defense_loss_pct: s.median_defense_loss_pct }));
  const carries = s => share(s, 'core') + share(s, 'major') >= 0.5;
  const replaceable = s => share(s, 'negligible') + share(s, 'removal_improves') >= 1 / 3;
  const strength = ([, a], [, b]) => (share(b, 'core') + share(b, 'major')) - (share(a, 'core') + share(a, 'major')) || b.n - a.n;
  const weakness = ([, a], [, b]) => (share(b, 'negligible') + share(b, 'removal_improves')) - (share(a, 'negligible') + share(a, 'removal_improves')) || b.n - a.n;
  const byKind = Object.fromEntries(['supports', 'skills', 'items', 'tree', 'config'].filter(k => model.keys[k]).map(k => [k, { n: model.keys[k].n, tiers: model.keys[k].tiers }]));
  return { builds: model.builds, components: model.rows, by_kind: byKind,
    supports_that_carry: pick('support:', strength, carries), supports_often_replaceable: pick('support:', weakness, replaceable),
    uniques_that_carry: pick('unique:', strength, carries), node_types: pick('tree:', strength),
    item_slots: pick('item:', strength, (s, k) => k.split(':').length === 2),
    skills_that_carry: pick('skill_first:', strength, carries), skills_often_replaceable: pick('skill_first:', weakness, replaceable),
    assumptions_that_matter: pick('config:', strength, carries), assumptions_rarely_matter: pick('config:', weakness, replaceable),
    caveat: 'Frequencies over a small, partly migrated (3.29 -> 3.30) corpus; PoB numbers only. A frequent core component is a hypothesis about why builds work, to be tested by ablation/transfer, not a rule.' };
}

export function learnCommand(args) {
  const { positional, options } = flags(args, ['limit', 'concurrency', 'builds', 'min-builds', 'top', 'out', 'min-level'], ['all']);
  const minLevel = Number(options['min-level'] ?? 80);
  const [op] = positional;
  if (op === 'ablate-all') {
    // Default: PoB host budget (POB_HOSTS or min(8, CPUs - 2)) split into builds in flight x lanes per build;
    // an explicit --concurrency alone keeps the former one-build-at-a-time run.
    const budget = ablationBudget(), builds = options.builds ? Number(options.builds) : options.concurrency ? 1 : budget.builds;
    if (!Number.isInteger(builds) || builds < 1 || builds > 16) throw new Error('--builds must be 1-16');
    return ablateCorpus({ limit: options.limit ? Number(options.limit) : null, concurrency: options.concurrency ? Number(options.concurrency) : budget.concurrency, all: !!options.all, minLevel, builds });
  }
  if (op === 'learn' || op === 'insights') {
    const training=readTrainingCards(),quality = options.all ? null : qualityFilter(training, { minLevel });
    const model = { ...trainTierModel(loadAblationRows({ keep: quality?.keep ?? new Set(training.map(cardStem)) })), quality_filter: quality ? { min_level: minLevel, kept: quality.kept, excluded: quality.excluded.length } : 'off except held-out reservations (--all)' };
    const file = path.join(corpusDirectory(), 'tier-model.json');
    atomicJson(file, model);
    const result = { ...(op === 'learn' ? { model_file: file, builds: model.builds, components: model.rows, keys: Object.keys(model.keys).length }
      : corpusInsights(model, { minBuilds: Number(options['min-builds'] ?? 2), top: Number(options.top ?? 15) })), quality_filter: quality ? filterReport(quality) : 'off (--all)' };
    if (options.out) atomicJson(path.resolve(options.out), result);
    return result;
  }
  throw new Error('Use corpus ablate-all [--limit N] [--builds N] [--all] | corpus learn [--all] | corpus insights [--min-builds 2] [--top 15] [--all] [--min-level 80]');
}
export const learnHelp = {
  'corpus ablate-all [--limit N] [--builds N] [--concurrency N] | corpus learn | corpus insights [--min-builds 2] [--top 15] [--out f.json] [--min-level 80] [--all]':
    'Ablate every corpus build with PoB (resumable), train the empirical tier model (research/lab/corpus/tier-model.json), read build-basics statistics: supports/uniques/node types/assumptions that carry builds or are replaceable. Quality filter by default (level >= 80, an ascendancy, one card per signature; excluded builds listed with reasons); --all disables it'
};
