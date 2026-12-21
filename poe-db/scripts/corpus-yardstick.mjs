// Fair strength yardstick of the corpus (plan revision 6, stage 1). A card keeps the author's Configuration tab
// (charges, Withered stacks, low life enemy...), a generated prototype runs on PoB new-build defaults, so their numbers
// are not comparable. Here every corpus build is recalculated like a prototype: the author's combat conditions are reset
// to defaults, the map boss of T16 gives boss DPS of the main skill and the sustained scenario gives EHP. Permanent
// choices (bandit, Pantheon) stay. The author's own numbers remain in the cards. The result is a lower bound for builds
// whose charges or debuffs have a real source: no uptime is inferred on either side.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { atomicJson, flags, readJson } from './workspace.mjs';
import { cardDirectory } from './build-card.mjs';
import { corpusDirectory } from './corpus.mjs';
import { ADAPTER_CONTRACT, runPob } from './pob.mjs';
import { balancedScore } from './design-metrics.mjs';
import { effectiveDps } from './analysis-core.mjs';
import { buildEncounter, mergeChanges } from './encounter.mjs';
import { loadEnemyDb } from './enemy-db.mjs';
import { loadBossScenarios } from './analysis-bosses.mjs';

export const YARDSTICK_SCHEMA = 'poe-corpus-yardstick/1';
export const YARDSTICK_TIER = 16;
export const yardstickFile = () => path.join(corpusDirectory(), 'yardstick.json');
export const PERMANENT_CHOICES = new Set(['bandit', 'pantheonMajorGod', 'pantheonMinorGod']);
const contract = () => `${YARDSTICK_SCHEMA}|adapter ${ADAPTER_CONTRACT.version}|T${YARDSTICK_TIER}`;
const round = v => (Number.isFinite(v) ? Math.round(v) : null);

// Pure: changes that put a corpus build on the generator's configuration.
export function neutralChanges(card) {
  const config = { customMods: '' }, reset = [];
  for (const a of card.assumptions ?? []) {
    if (PERMANENT_CHOICES.has(a.key)) continue;
    config[a.key] = a.key === 'ruthlessSupportMode' ? 'AVERAGE' : a.default;
    reset.push(a.key);
  }
  const sel = card.skills?.main_selection;
  return { reset, changes: { config, ...(sel && sel.chosen_group !== sel.saved_group ? { selection: { main_socket_group: sel.chosen_group } } : {}) } };
}

const median = v => { const s = v.filter(Number.isFinite).sort((a, b) => a - b); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const upperQuartile = v => { const s = v.filter(Number.isFinite).sort((a, b) => a - b), i = (s.length - 1) * 0.75, h = Math.floor(i); return s.length ? s[h] + (i - h) * ((s[h + 1] ?? s[h]) - s[h]) : null; };
export const MIN_OWN = 3;
// Pure: reference strength of a skill. rows = matched hint rows [{pob, basis}], table = yardstick rows by PoB hash.
// Own builds of the skill when there are at least MIN_OWN, then with those of its gem family (base gem and transfigured
// variants), otherwise own and similar ones together, named as such. strong_balanced = upper quartile: a good build, not
// the typical one (informational).
export function skillYardstick(rows, table = {}) {
  // Zero DPS means PoB could not calculate the skill without its conditions (Discharge without charges): unknown, not
  // weak. Loadouts of one build with the same numbers count once.
  const seen = new Set(), known = rows.map(r => ({ basis: r.basis, ...(table[r.pob] ?? {}) })).filter(r => {
    const key = `${r.boss_dps}|${r.ehp}`;
    return Number.isFinite(r.balanced) && r.boss_dps > 0 && !seen.has(key) && seen.add(key);
  });
  const own = known.filter(r => r.basis === 'same_skill'), family = known.filter(r => r.basis !== 'similar_tags');
  const basis = own.length >= MIN_OWN ? 'same_skill' : family.length >= MIN_OWN ? 'skill_family' : 'similar_tags';
  const used = basis === 'same_skill' ? own : basis === 'skill_family' ? family : known;
  return { basis, builds: used.length, own: own.length, family: family.length, weak_reference: used.length < MIN_OWN || basis !== 'same_skill',
    median_boss_dps: round(median(used.map(r => r.boss_dps))), median_ehp: round(median(used.map(r => r.ehp))), median_balanced: round(median(used.map(r => r.balanced))), strong_balanced: round(upperQuartile(used.map(r => r.balanced))),
    configuration: 'PoB new-build defaults on both sides; author conditions reset' };
}
export function strengthVs(metrics, yardstick) {
  const score = balancedScore(metrics?.boss_dps, metrics?.ehp);
  return score == null || !(yardstick?.median_balanced > 0) ? null : Math.round(score / yardstick.median_balanced * 1000) / 1000;
}

let cache = null;
export function loadYardstick(file = yardstickFile()) {
  if (!fs.existsSync(file)) return null;
  const mtime = fs.statSync(file).mtimeMs;
  if (cache?.file !== file || cache.mtime !== mtime) cache = { file, mtime, data: readJson(file) };
  return cache.data.contract === contract() ? cache.data : null; // stale adapter: no reference rather than a wrong one
}

// Damage of the main skill only: the author's FullDPS can add other skills or a whole minion army, a prototype's cannot.
function measure(card, encounter) {
  const file = path.join(corpusDirectory(), 'xml', card.identity.file), { changes, reset } = neutralChanges(card);
  // An option this PoB version does not have cannot affect the calculation: leave it out instead of losing the build.
  let run; for (;;) try { run = runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes }); break; } catch (e) {
    const key = unknownOption(e.message); if (!key || !(key in changes.config)) throw e;
    delete changes.config[key];
  }
  const boss = runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: mergeChanges(changes, encounter.changes) });
  const scope = card.damage?.scope ?? 'player', output = scope === 'minion' ? boss.minion_output : boss.output;
  const boss_dps = output ? round(effectiveDps(output).value) : null, ehp = round(run.output?.TotalEHP);
  return { file: card.identity.file, skill: card.skills.main.name, ascendancy: card.identity.ascendancy, boss_dps, ehp, balanced: balancedScore(boss_dps, ehp),
    dps_scope: scope, author_dps: card.damage?.effective_dps ?? null, reset: reset.length };
}

export const unknownOption = message => /Unknown configuration option: (\w+)/.exec(message ?? '')?.[1] ?? null;
const self = fileURLToPath(import.meta.url);
export async function buildYardstick({ limit = null, jobs = 1, cards = cardDirectory(), file = yardstickFile(), log = () => {} } = {}) {
  const prev = loadYardstick(file), rows = { ...(prev?.rows ?? {}) };
  const todo = [];
  for (const f of fs.readdirSync(cards).filter(f => f.endsWith('.json')).sort()) {
    const c = readJson(path.join(cards, f));
    if (c.kind !== 'build_card' || !c.skills?.main?.name || rows[c.identity.pob_sha256]) continue;
    if (fs.existsSync(path.join(corpusDirectory(), 'xml', c.identity.file))) todo.push(path.join(cards, f));
  }
  const list = limit ? todo.slice(0, limit) : todo, started = Date.now(), failed = [];
  const dir = path.join(os.tmpdir(), 'poe-yardstick-' + randomUUID()); fs.mkdirSync(dir, { recursive: true });
  try {
    const shards = Array.from({ length: Math.min(jobs, list.length) }, (_, i) => list.filter((_, k) => k % jobs === i));
    await Promise.all(shards.map((s, i) => new Promise((resolve, reject) => {
      const input = path.join(dir, i + '.in.json'); atomicJson(input, s);
      const child = spawn(process.execPath, [self, 'shard', input, path.join(dir, i + '.out.jsonl')], { windowsHide: true, stdio: ['ignore', 'ignore', 'pipe'] });
      let err = ''; child.stderr.on('data', d => { err += d; });
      child.on('error', reject);
      child.on('close', code => code === 0 ? resolve() : reject(Error(`yardstick shard ${i} failed: ${err.slice(-500)}`)));
    })));
  } finally {
    // Finished builds are kept even when one shard dies; a rerun resumes from them.
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.out.jsonl'))) for (const line of fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter(Boolean)) {
      const r = JSON.parse(line); if (r.error) failed.push(r); else rows[r.pob] = r.row;
    }
    atomicJson(file, { schema: YARDSTICK_SCHEMA, contract: contract(), created_at: new Date().toISOString(), rows });
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const v = Object.values(rows), ratio = v.filter(r => r.author_dps > 0 && r.boss_dps != null).map(r => r.boss_dps / r.author_dps);
  log(`${list.length} builds in ${Math.round((Date.now() - started) / 1000)} s`);
  return { builds: v.length, measured_now: list.length - failed.length, remaining: todo.length - list.length, failed, seconds: Math.round((Date.now() - started) / 1000),
    median_boss_dps: round(median(v.map(r => r.boss_dps))), median_ehp: round(median(v.map(r => r.ehp))), median_share_of_author_dps: Math.round((median(ratio) ?? 0) * 1000) / 1000 };
}

export function yardstickCommand(args) {
  const { options } = flags(args, ['limit', 'jobs'], []);
  const int = k => { if (options[k] == null) return undefined; const n = Number(options[k]); if (!Number.isInteger(n) || n < 1) throw Error(`--${k} must be a positive integer`); return n; };
  return buildYardstick({ limit: int('limit') ?? null, ...(int('jobs') ? { jobs: int('jobs') } : {}), log: m => process.stderr.write(m + '\n') });
}
export const yardstickHelp = { 'corpus yardstick [--limit N] [--jobs 1]': 'Recalculate corpus builds on the generator configuration (author combat conditions reset, T16 map boss DPS, sustained EHP): the fair strength reference of design hints and the scoreboard; incremental, rerun after corpus add; each job keeps one PoB host of up to 1.5 GB' };

if (process.argv[1] && path.resolve(process.argv[1]) === self && process.argv[2] === 'shard') {
  const encounter = buildEncounter(loadEnemyDb(), loadBossScenarios(), { enemy: 'map_boss', tier: YARDSTICK_TIER, mods: [] });
  for (const f of readJson(process.argv[3])) {
    const card = readJson(f); let out;
    try { out = { pob: card.identity.pob_sha256, row: measure(card, encounter) }; } catch (e) { out = { pob: card.identity.pob_sha256, file: card.identity.file, error: String(e.message).slice(0, 200) }; }
    fs.appendFileSync(process.argv[4], JSON.stringify(out) + '\n');
  }
}
