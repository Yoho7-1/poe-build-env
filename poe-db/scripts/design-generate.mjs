import {probePackages} from './design-packages.mjs';
import {requestScore} from './design-search-context.mjs';
import {valuesOf} from './design-optimize.mjs';
import {workflow} from './design-workflow.mjs';
import {deliver} from './design-deliver.mjs';
import {deliveryGate} from './build-feasibility.mjs';
import {identityHash} from './delivered-identity.mjs';
import {marketContext} from './market-context.mjs';
import {automaticLocalSearch} from './design-local-search.mjs';
import {robustnessReport} from './design-robustness.mjs';
import {summarise,explosionText,balancedScore} from './design-metrics.mjs';
import {probeKitFill,repairResists,repairAttributes,repairLifeCost} from './design-gear.mjs';
import { probeUtilityGems, probeReservePackages, RESERVE_NODES } from './design-utility.mjs';
import {repairManaLast,payableUniques} from './design-mana.mjs';
import {polishTree,refineLink} from './design-polish.mjs';
import {stepPlan,triagePlan,bestTriage} from './design-budget.mjs';
import {finalizeKits,rankPackages,tradeoffReport} from './price-finalize.mjs';
import {kitManifest,quoteKit,importLocalQuotes} from './price-ledger.mjs';
import {rareConflictDrops} from './design-acquisition.mjs';
import {architectureRepairPlans} from './design-architecture-repair.mjs';
import {resourceModel} from './analysis-core.mjs';
import {supportUtility} from './support-utility.mjs';
import {legalizeBuildItems,rareSlotLegality,proposeRareReplacements,generatorItemLegality,legalizeInactiveItemSets,slotCandidates,legalizeItemText,priceTieBreak,proposalConfirmed,confirmedPositions,TIE_BREAK_DEFAULTS} from './rare-replacement.mjs';
import {triageSeed,repairMoves,mergeChanges,screenVerdict,requirementNames,repairReserve,reserveLedger,DEFAULTS as SEED_REPAIR_DEFAULTS,SCHEMA as SEED_REPAIR_SCHEMA} from './design-seed-repair.mjs';
import {replacementCraftOptions,craftPriceFor,withCraftPrices} from './rare-craft-price.mjs';
// WP5 Build Request Mode: request -> candidate architectures -> PoB prototypes -> hard filters -> Pareto front.
// Every choice is made by code over local data or by PoB probes; the agent picks the request and interprets.
//   candidates : knowledge DB active gems (types/tags) x requested ascendancies, scored by design-blueprint rules
//   tree       : greedy legal allocation (tree-graph BFS) of notables matching the skill's scaling axes + life
//   items      : rare kit from item-builder (legal mods, mid tiers), weapon family from skill weapon restrictions
//   screen     : bare prototype (skill alone) through PoB, ranked by engine DPS
//   supports   : each type-compatible support probed alone through PoB (analysis-candidates prefilter), top N kept
//   auras/curse: reservation skills and, when an ascendancy node needs cursed enemies, Blasphemy + hex probed
//   evaluation : final prototype + analyze encounter (map boss, rare) at the requested tier
// Results go to research/lab/designs/<run>/; rejected prototypes become lab `failure` records.
import fs from 'node:fs';
import {components,targetConfig,targetDamage,searchDamage,goalProgress,componentKeys} from './design-objectives.mjs';
import {directedAxes,gemEdges,directedSupports,diverseStarts} from './design-directions.mjs';
import { generationCheckpoint } from './design-checkpoint.mjs';
import { calculationControl, withCalculationControl, architectureProgress } from './calculation-control.mjs';
import { jobCommand } from './design-jobs.mjs';
import { calculatedState, verifyStateExport } from './design-state.mjs';
import { orderByModel, modelProvenance } from './model-order.mjs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { dbRoot, projectRoot, flags, readJson, atomicJson, resolveBaseXml } from './workspace.mjs';
import { runPob, newPob, inspectBuild, scenarios, pobConfigVars, decodeBuild } from './pob.mjs';
import { validatePrototype, specFromInspect, supportProbeVeto, externalSourceNeeds } from './mechanic-validate.mjs';
import { foundationReport, chooseNormGroup, sustainComponents, corpusNorms } from './corpus-norms.mjs';
import { loadTree, rootsFor, distances, connectOne, allocationRoutes, treeSpecFields } from './tree-graph.mjs';
import { designHints } from './design-hints.mjs';
import { probeHintUniques } from './design-uniques.mjs';
import { itemKit, KIT_LEVELS, kitLevelOf, ELDRITCH_SLOTS, ordinaryJewelTexts } from './design-kit.mjs';
import {packAuraGroups,socketGroupIssues,physicalSocketPlans,socketedItemText,trimHandAddedGems} from './design-sockets.mjs';
import {parsePhysicalSockets} from './physical-sockets.mjs';
import {searchBuild,searchCommand} from './design-search.mjs';
import { clusterCandidates, clusterText, outerClusterSockets, innerClusterSockets, nestedCandidates } from './design-cluster.mjs';
import { pobGems, supportCompatible, readBuild, anointOptions, withAnoint, currentAnoint } from './analysis-candidates.mjs';
import { seedsFor, nativeSeedRow, authorLinkWithinLimit, neutralConfig, weaponCompatible, slotItemText, asciiLabel, trimTreeLeaves, reservingGroups } from './design-seed.mjs';
import { readCards } from './corpus-learn.mjs';
import { buttonEstimate, buildCard } from './build-card.mjs';
import { noveltyScore, loadNoveltyCorpus } from './novelty.mjs';
import { optimizeCommand, optimizeHelp } from './design-optimize.mjs';
import { reverseCommand, reverseHelp } from './design-reverse.mjs';
import { runBatch, defaultConcurrency } from './analysis-engine.mjs';
import { canonicalJson, metrics as coreMetrics, selectedDamage } from './analysis-core.mjs';
import { damageOf, analyzeEncounter } from './analysis-encounter.mjs';
import { createRecord } from './lab.mjs';
import { referenceDb, exampleQuery } from './reference-store.mjs';
import { loadBuild } from './build-store.mjs';
import * as B from './design-blueprint.mjs';
import { valueOf, layerGain, layerRecord, decideLayer, probeKitLayers, manaCondition, priorContext, probePriorKeystones, jewelSocketForces, regrowWith } from './design-layers.mjs';
import { loadPriors, keystonePlan, trimOrder } from './design-priors.mjs';
import { parseBudget, prototypeVariants, priceVariant, selectInBudget, withPriceContext, priceSummary, clusterParts } from './design-variants.mjs';

const disclaimer = 'Generated prototypes are engine sketches with generic rare items and a greedy tree; numbers compare architectures under one item/tree policy, they are not optimised builds and not game tests.';
const round = (v, d = 0) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const slug = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// ---------- data ----------
let gemCache = null;
export function loadGems() {
  if (gemCache) return gemCache;
  const db = new DatabaseSync(path.join(dbRoot, 'data/knowledge-3.30.sqlite'), { readOnly: true });
  try {
    const pob = pobGems();
    const out = new Map();
    for (const r of db.prepare("SELECT id,name,eligibility,payload_json FROM records WHERE category='gems'").all()) {
      const d = JSON.parse(r.payload_json);
      const a = d.active_skill ?? {};
      const p = pob.get(r.id);
      out.set(r.id, { id: r.id, name: p?.name ?? d.display_name ?? r.name, pob_known: !!p, pob_tags: p?.tags ?? {}, eligibility: r.eligibility,
        is_support: !!d.is_support, colour: d.color ?? null, tags: d.tags ?? [], types: a.types ?? [], minion_types: a.minion_types ?? [],
        edges:gemEdges(d),modText:Object.values(d.static?.stat_text??{}),
        weapon_restrictions: a.weapon_restrictions ?? [], description: a.description ?? '', support_gem: d.support_gem ?? null,
        release: d.base_item?.release_state ?? null, natural_max_level: p?.naturalMaxLevel ?? 20 });
    }
    gemCache = out;
    return out;
  } finally { db.close(); }
}

// ---------- tree ----------
// Greedy: repeatedly allocate the node with the best value per point of path (0-1 BFS over the PoB traversal
// rules) until the budget is spent. Masteries and keystones are not chosen (mastery effects and keystone trade-offs
// are left to WP6 / the agent). Small nodes count with 30% of their axis value, so leftover points go to them.
export function growTree(t, cls, { ascendancy = null, valueOf, budget, start = null, strategy='efficient' }) {
  const allocated = new Set(start ?? [cls.start]);
  const picks = [];
  let left = budget;
  const pool = [...t.nodes.values()].filter(n => n.eligibility === 'tree_defined' && n.group != null && !n.proxy
    && !n.multiple_choice_option && (ascendancy ? n.ascendancy === ascendancy : !n.ascendancy) && ['notable', 'normal'].includes(n.type));
  const value = new Map(pool.map(n => [n.id, valueOf(n)]).filter(([, v]) => v.value > 0));
  while (left > 0 && value.size) {
    const routes=allocationRoutes(t,rootsFor(t,cls,allocated,ascendancy),allocated),dist=routes.dist;
    let best = null;
    for (const [id, v] of value) {
      if (allocated.has(id)) continue;
      const d = dist.get(id);
      if (d == null || d < 1 || d > left) continue;
      const route=routes.path(id),routeValue=route.reduce((sum,node)=>sum+(value.get(node)?.value??0),0);
      const ratio = routeValue / d**(strategy==='reach'?0.5:strategy==='coverage'?0:1);
      if (!best || ratio > best.ratio || (ratio === best.ratio && d < best.d)) best = { id, d, ratio, v,route };
    }
    if (!best) break;
    const step = {added:best.route};
    if (!step || step.added.length > left) { value.delete(best.id); continue; }
    step.added.forEach(id => allocated.add(id));
    left -= step.added.length;
    const n = t.nodes.get(best.id);
    if (n.type === 'notable') picks.push({ id: n.id, name: n.name, points: step.added.length, axes: best.v.axes, value: round(best.v.value, 2), reqs: best.v.reqs ?? [] });
    value.delete(best.id);
  }
  // PoB PassiveSpec:CountAllocNodes excludes multiple-choice options.
  // Choose exactly one sibling per allocated parent, without spending another point.
  if(ascendancy)for(const parent of [...allocated]){
    const options=[...t.nodes.get(parent).links].map(id=>t.nodes.get(id))
      .filter(n=>n?.multiple_choice_option&&n.ascendancy===ascendancy&&n.eligibility==='tree_defined')
      .map(n=>({n,v:valueOf(n)})).filter(x=>x.v.value>0)
      .sort((a,b)=>b.v.value-a.v.value||a.n.id-b.n.id);
    if(!options.length)continue;
    const {n,v}=options[0];
    allocated.add(n.id);
    picks.push({id:n.id,name:n.name,points:0,axes:v.axes,value:v.value,reqs:v.reqs??[]});
  }
  const added = [...allocated].filter(id => id !== cls.start && !(start ?? []).includes(id) && t.nodes.get(id).type !== 'ascendancy_start');
  return { allocate: added, picks, unspent: left };
}

// Plan revision 5: corpus hints add value to the notables builds of this skill allocate (HINT_NODE_WEIGHT x share),
// and request.required_nodes (keystone/notable names) are forced: main-tree ones through `force`, ascendancy ones
// through the ascendancy growth start. PoB still measures the whole prototype.
export const HINT_NODE_WEIGHT = 3;
export function requiredNodeIds(t, request, ascendancy) {
  const main = [], asc = [], missing = [];
  for (const name of request.required_nodes ?? []) {
    const n = [...t.nodes.values()].find(x => x.name?.toLowerCase() === String(name).toLowerCase() && x.eligibility === 'tree_defined' && ['keystone', 'notable'].includes(x.type) && (!x.ascendancy || x.ascendancy === ascendancy));
    if (!n) missing.push(name); else (n.ascendancy ? asc : main).push(n.id);
  }
  return { main, asc, missing };
}
function treeFor(t, gem, clsName, ascendancy, request, points, treeAttrs = [], family = null, force = [], strategy='efficient', hints = null) {
  const cls = t.classes.find(c => c.name === clsName);
  const required = requiredNodeIds(t, request, ascendancy);
  force = [...new Set([...required.main, ...force])];
  const hintShare = new Map([...(hints?.tree_notables ?? []), ...(hints?.ascendancy_notables ?? [])].map(h => [h.name, h.share]));
  const hintBonus = n => HINT_NODE_WEIGHT * (hintShare.get(n.name) ?? 0);
  // WP11: forced nodes (a keystone or mastery group a repair probes): their paths are allocated first and the greedy
  // tree grows around them on the remaining points, so a forced node always costs the same point budget.
  const forced = new Set([cls.start]);
  for (const id of force) { const step = connectOne(t, cls, forced, Number(id), null); if (step) step.added.forEach(x => forced.add(x)); }
  const forcedPath = [...forced].filter(id => id !== cls.start);
  // Flask-free mana: self-cast/attack skills also value mana regeneration/cost nodes (resource axis).
  const axes = [...B.axesFor(gem), ...directedAxes(gem,request,strategy), ...(request.constraints?.no_mana_flask && B.damageFormOf(gem) !== 'minion' ? [B.RESOURCE_AXIS] : []), ...treeAttrs.map(B.attributeAxis)];
  const themes = B.skillThemes(gem);
  const growMain = extra => growTree(t, cls, { strategy,budget: points + extra - forcedPath.length, start: [...forced], valueOf: n => { const v = B.nodeValue(n.stats, axes, { family }); const h = hintBonus(n); return { ...v, value: v.value * (n.type === 'normal' ? 0.3 : 1) + h, axes: h ? [...v.axes, 'hint:corpus'] : v.axes }; } });
  // Ascendancy: axis value + 2 per requested theme the node provides; nodes whose condition the skill cannot meet
  // (and no generator enabler exists) are worth nothing. Remaining points go to the nearest notable (filler).
  const ascValue = n => {
    const reqs = B.nodeRequirements(n.stats), met = B.requirementsMet(reqs, themes);
    if (required.asc.includes(n.id)) return { value: 100, axes: ['required'], reqs };
    if (!met.ok) return { value: 0, axes: [], reqs };
    const v = B.nodeValue(n.stats, axes, { family });
    const text = n.stats.join('\n');
    const th = (request.themes ?? []).filter(k => B.THEMES[k].node.test(text));
    const generic = n.type === 'notable' ? 0.2 : 0.05;
    // A display's best child contributes to the branch value only once.
    const child = !n.multiple_choice_option ? Math.max(0,...[...n.links].map(id=>t.nodes.get(id))
      .filter(x=>x?.multiple_choice_option&&x.ascendancy===ascendancy).map(x=>ascValue(x).value)) : 0;
    const h = hintBonus(n);
    const equipmentAxis=strategy==='reach'&&targetDamage(request)&&/per Corrupted Item Equipped|for each Corrupted Item Equipped/i.test(text)&&v.value>0?8:0;
    return { value: v.value + equipmentAxis + 2 * th.length + generic + h + child, axes: [...v.axes, ...th.map(k => `theme:${k}`), ...(h ? ['hint:corpus'] : [])], reqs };
  };
  const asc = growTree(t, cls, { ascendancy, budget: 8, valueOf: ascValue });
  const extra=asc.allocate.reduce((s,id)=>s+(t.nodes.get(id)?.granted_points??0),0);
  const main=growMain(extra);
  const enablers = [...new Set(asc.picks.flatMap(p => B.requirementsMet(p.reqs, themes).enablers))];
  return { strategy,allocate: [...forcedPath, ...main.allocate, ...asc.allocate], forced: forcedPath, required_missing: required.missing, main_picks: main.picks, ascendancy_picks: asc.picks, unspent: main.unspent + asc.unspent, enablers, axes };
}

// Plan revision 5: keystones corpus builds of this skill take (share >= HINT_KEYSTONE_SHARE, at most 3) join the
// keystone probe; a confirmed prior on the same keystone keeps its own decision.
export const HINT_KEYSTONE_SHARE = 0.25;
export function hintKeystonePlan(hints, allocated = [], priors = []) {
  const have = new Set([...allocated, ...priors.filter(p => p.active && p.kind === 'keystone').map(p => p.node)]);
  return (hints?.keystones ?? []).filter(k => k.share >= HINT_KEYSTONE_SHARE && !have.has(k.name)).slice(0, 3)
    .map(k => ({ prior: 'corpus_hint', node: k.name, action: 'probe', reason: `corpus hint: ${k.own ?? 0} of ${hints.same_skill ?? 0} builds of the skill, weighted share ${Math.round(k.share * 100)}% with ${hints.similar ?? 0} similar builds` }));
}

// Hints of one candidate (skill x ascendancy); null when the corpus is missing. Cached per process.
const hintCache = new Map();
export function hintsForRow(row, gems, t) {
  const key = row.gem + '|' + row.ascendancy;
  if (!hintCache.has(key)) { const g = gems.get(row.gem); try { hintCache.set(key, designHints({ skill: g.name, tags: g.tags ?? [], ascendancy: row.ascendancy, t })); } catch { hintCache.set(key, null); } }
  return hintCache.get(key);
}
// No ascendancy in the request: the ascendancies corpus builds of the skill (or the nearest by tags) use most, then
// the best node-scored ones, up to AUTO_ASCENDANCIES. Recorded as an assumption of the request.
export const AUTO_ASCENDANCIES = 3;
export function chooseAscendancies(request, { gems = loadGems(), t = loadTree(), hints = null } = {}) {
  const g = [...gems.values()].find(x => !x.is_support && [x.id, x.name].some(v => v?.toLowerCase() === request.skill.toLowerCase()));
  if (!g) return [];
  const h = hints ?? (() => { try { return designHints({ skill: g.name, tags: g.tags ?? [] }); } catch { return null; } })();
  const names = [...new Set((h?.ascendancies ?? []).map(a => B.normalizeAscendancy(a.name)).filter(Boolean))];
  if (names.length < AUTO_ASCENDANCIES) {
    const all = Object.keys(B.ASCENDANCY_CLASS).map(a => ({ class: B.ASCENDANCY_CLASS[a], ascendancy: a }));
    for (const r of candidates({ ...request, classes: all }, { gems, t }).rows) if (!names.includes(r.ascendancy)) names.push(r.ascendancy);
  }
  const chosen = names.slice(0, AUTO_ASCENDANCIES);
  request.assumptions = [...(request.assumptions ?? []), 'ascendancies chosen by the lab (corpus use of the skill, then node score): ' + chosen.join(', ')];
  return chosen.map(a => ({ class: B.ASCENDANCY_CLASS[a], ascendancy: a }));
}

// ---------- engine helpers ----------
// Calculation budget. sub(n) gives a step or a prototype its own cap: it takes from the parent as it goes, and what a
// step leaves unused stays with the parent (later prototypes get it), so early steps cannot starve later ones (WP11).
// A metered budget also counts engine reservations it was never told about (auxiliary runs, encounter
// analyses, export replay): meter() returns the calculation-control usage since the budget was opened.
// Without it a job share under-counts and the global hard limit stops the whole generation mid-job
// (scoreboard 30.11.2026: guardian-skeletons lost a passed prototype that way).
class Budget {
  constructor(max, parent = null, meter = null) { this.max = max; this.used = 0; this.parent = parent; this.meter = meter; }
  spent() { return Math.max(this.used, this.meter ? this.meter() : 0); }
  left() { return Math.max(0, Math.min(this.max - this.spent(), this.parent ? this.parent.left() : Infinity)); }
  take(n) { this.used += n; this.parent?.take(n); }
  sub(n, meter = null) { return new Budget(Math.max(0, Math.min(Math.floor(n), this.left())), this, meter); }
}
function bestDps(r) { return selectedDamage(r).value ?? 0; }
function batch(file, changesList, budget, concurrency) {
  const list = changesList.slice(0, Math.max(0, budget.left()));
  if (!list.length) return { results: new Map(), truncated: changesList.length };
  const b = runBatch({ file, scenario: 'sustained', changesList: list, concurrency });
  budget.take(b.runs);
  return { get: c => b.results.get(canonicalJson(c)), truncated: changesList.length - list.length };
}
const baseFiles = new Map();
function classBase(dir, cls, asc, level) {
  const key = `${asc}-${level}`;
  if (baseFiles.has(path.join(dir,key))) return baseFiles.get(path.join(dir,key));
  const file = path.join(dir, 'bases', `${key}.xml`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    newPob({ className: cls, ascendancy: asc, level, changes: {}, saveXml: file });
  }
  baseFiles.set(path.join(dir,key), file);
  return file;
}
const withGroup = (changes, group) => ({ ...changes, skills: { add_groups: [...(changes.skills?.add_groups ?? []), group] } });
const gemSpec = (g, q = 20) => ({ name: g.name, level: Math.min(20, g.natural_max_level ?? 20), quality: q });

// ---------- candidates ----------
export function requestedSkill(g, request) {
  return request.skill == null || [g?.id, g?.name].some(x => x?.toLowerCase() === request.skill.toLowerCase());
}
// For a player a transfigured gem (`Cyclone of Tumult`) is the requested skill. Separate architectures per variant
// split the budget (16.12.2026: three of 90 calculations left the best one 320 and its repairs undone), so variants are
// tried on the finished build, one calculation each, before the tree and link polish adapt to the chosen one.
// request.transfigured === false, or a requested variant itself, keeps the named gem.
export function transfiguredVariants(gems, g, request) {
  if (request.transfigured === false || !g || g.is_support) return [];
  const base = g.name.toLowerCase() + ' of ';
  return gems.filter(x => x.id !== g.id && !x.is_support && x.pob_known && x.eligibility === 'released_in_client' && (!x.release || x.release === 'released')
    && x.name.toLowerCase().startsWith(base) && B.isMainSkillCandidate(x).ok && B.weaponFamilyFor(x) === B.weaponFamilyFor(g));
}
export function candidates(request, { gems = loadGems(), t = loadTree() } = {}) {
  const excluded = {}, rows = [];
  const skip = (reason, g) => { (excluded[reason] ??= { count: 0, examples: [] }).count++; if (excluded[reason].examples.length < 5) excluded[reason].examples.push(g.name); };
  for (const g of gems.values()) {
    if (!requestedSkill(g, request)) { skip('requested_skill_mismatch',g); continue; }
    const ok = B.isMainSkillCandidate(g);
    if (!ok.ok) { if (!g.is_support) skip(ok.reason, g); continue; }
    if (!g.pob_known) { skip('not_in_pob', g); continue; }
    if (g.release && g.release !== 'released') { skip(`release_${g.release}`, g); continue; }
    const family = B.weaponFamilyFor(g);
    if (!family) { skip('no_weapon_kit', g); continue; }
    for (const cls of request.classes) {
      const ascNodes = [...t.nodes.values()].filter(n => n.ascendancy === cls.ascendancy && n.type === 'notable' && n.eligibility === 'tree_defined').map(n => ({ name: n.name, stats: n.stats }));
      const s = B.scoreCandidate(g, cls, ascNodes, request);
      rows.push({ id: `${slug(g.id)}--${slug(cls.ascendancy)}`, gem: g.id, skill: g.name, class: cls.class, ascendancy: cls.ascendancy, family,
        form: B.damageFormOf(g), damage_types: B.damageTypesOf(g), ...s });
    }
  }
  return { rows: rows.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id)), excluded };
}

// The main group's active gem replaced by each transfigured variant on the finished build; the best gain of at least 1%
// is kept when it does not add unmet attributes or make the skill unpayable (sustain is repaired last). row keeps the
// chosen gem, variant_of the requested one.
function probeMainVariant({ file, final, finalChanges, row, proto, request, gems, budget, concurrency }) {
  const variants = transfiguredVariants([...gems.values()], gems.get(row.gem), request);
  const main = finalChanges.skills?.add_groups?.findIndex(g => g.main) ?? -1;
  if (!variants.length || main < 0 || budget.left() < 1) return { final, finalChanges, layer: null };
  const swap = v => ({ ...finalChanges, skills: { ...finalChanges.skills, add_groups: finalChanges.skills.add_groups.map((g, i) => i !== main ? g : { ...g, gems: g.gems.map((x, k) => k === 0 ? { ...x, name: v.name } : x) }) } });
  const list = variants.map(v => ({ v, c: swap(v) })), res = batch(file, list.map(x => x.c), budget, concurrency), now = valueOf(final);
  const probes = list.map(x => { const r = res.get?.(x.c); if (!r || r.error) return null; const v = valueOf(r); return { ...x, r, gain: layerGain(v, now), ok: v.unmet <= now.unmet && !cannotPay(r) }; }).filter(Boolean);
  const best = probes.filter(p => p.ok && p.gain.total >= 1).sort((a, b) => b.gain.total - a.gain.total)[0] ?? null;
  const tried = probes.map(p => `${p.v.name} ${p.gain.total >= 0 ? '+' : ''}${p.gain.total}%${p.ok ? '' : ' (attributes or cost)'}`).join(', ');
  if (best) { row.variant_of = row.skill; row.skill = best.v.name; row.gem = best.v.id; proto.gem = best.v; }
  return { final: best?.r ?? final, finalChanges: best?.c ?? finalChanges,
    layer: layerRecord('main_variant', !!best, best?.gain ?? null, row.variant_of ?? row.skill, best ? `${best.v.name} instead of ${row.variant_of}: ${tried}` : (tried ? `no variant gains: ${tried}` : 'not probed (calculation budget)'), { tried: probes.length }) };
}

// Prototype changes for one architecture (without supports/auras/enablers).
export function prototypeChanges(row, request, t, gems, { needAttrs = row.initial_attributes??[], treeAttrs = [], reserve = 0, force = [], mana = row.initial_mana??{} } = {}) {
  const g = gems.get(row.gem);
  // PoB: level-1 + quest points (23 incl. bandits off); exact budget re-read from the engine. `reserve` points are
  // left for masteries (WP5b: corpus norm median), spent by probeMasteries.
  const points = request.level - 1 + 22 + 1 - reserve;
  const tree = treeFor(t, g, row.class, row.ascendancy, request, points, treeAttrs, row.family, force,row.tree_strategy, row.hints);
  // Armour/jewellery attribute follows the class; gem attribute deficits are covered by the attribute repair.
  const attr = B.CLASS_ATTRIBUTES[row.class][0];
  // mana: kit mana affixes chosen by the WP11 mana repair ({regen, leech}); the flask-free constraint keeps regen on.
  const kitArgs = { attr, family: row.family, damageTypes: row.damage_types, form: row.form, needAttrs, manaRegen: (!!request.constraints?.no_mana_flask && row.form !== 'minion') || !!mana.regen, manaLeech: !!mana.leech, axes: tree.axes, level: kitLevelOf(request), ...(row.kit_fill?.length ? { fill: row.kit_fill } : {}), ...(row.kit_first?.length ? { first: row.kit_first } : {}) };
  const kit = itemKit(kitArgs);
  const changes = { ...(request.target_scenario?{config:targetConfig(request)}:{}), tree: { allocate: tree.allocate, ascendancy_points: 8 }, replace_items: kit.replace_items,
    skills: { add_groups: [{ label: 'Main', slot: 'Body Armour', main: true, gems: [gemSpec(g)] }] } };
  return { changes, tree, kit, kitArgs, gem: g, force, mana };
}

// WP5b: masteries. Candidates are mastery nodes of tree groups the prototype already allocated; every effect option is
// probed by PoB on top of the current changes. Value = DPS gain % + EHP gain % (+ a bonus when the effect turns a
// mana deficit into sustain, or fixes an unmet attribute). Greedy pick of at most `count`, one effect id per tree,
// one effect per node. Points come from the reserve the tree left free (count = corpus norm median).
export function masteryCandidates(t, allocated) {
  const groups = new Set([...allocated].map(id => t.nodes.get(Number(id))).filter(n=>n?.type==='notable').map(n=>n.group).filter(g => g != null));
  return [...t.nodes.values()].filter(n => n.type === 'mastery' && groups.has(n.group) && n.mastery_effects?.length && !n.ascendancy)
    .flatMap(n => n.mastery_effects.map(e => ({ node: n.id, name: n.name, effect: e.effect, text: e.stats.join(' / ') })));
}
export function pickMasteries(rows, count) {
  const chosen = [], nodes = new Set(), effects = new Set();
  for (const r of [...rows].sort((a, b) => b.value - a.value || a.node - b.node || a.effect - b.effect)) {
    if (chosen.length >= count) break;
    if (!(r.value > 0) || nodes.has(r.node) || effects.has(r.effect)) continue;
    chosen.push(r); nodes.add(r.node); effects.add(r.effect);
  }
  return chosen;
}
function probeMasteries({ file, base, request={}, t, budget, concurrency, count, cap = 120 }) {
  if (count <= 0) return { chosen: [], probes: 0, reason: 'no mastery reserve' };
  const allocated = new Set((base.tree?.allocate ?? []).map(String));
  const cands = masteryCandidates(t, allocated).slice(0, cap);
  if (!cands.length) return { chosen: [], probes: 0, reason: 'no mastery in allocated groups' };
  const mk = c => ({ ...base, tree: { ...base.tree, masteries: [...(base.tree.masteries ?? []), { node: c.node, effect: c.effect }] } });
  const res = batch(file, [base, ...cands.map(mk)], budget, concurrency);
  if (!res.get) return { chosen: [], probes: 0, reason: 'budget' };
  const damage=r=>targetDamage(request)?searchDamage(request,r)??0:bestDps(r);
  const r0 = res.get(base), d0 = damage(r0), e0 = r0?.output?.TotalEHP ?? 0, s0 = sustainOf(r0), u0 = unmetAttrs(r0).length;
  const rows = cands.map(c => {
    const r = res.get(mk(c));
    if (!r || r.error) return null;
    const dg = d0 > 0 ? (damage(r) / d0 - 1) * 100 : 0, eg = e0 > 0 ? ((r.output?.TotalEHP ?? 0) / e0 - 1) * 100 : 0;
    const manaFix = s0 < 0 && sustainOf(r) >= 0 ? 25 : s0 < 0 && sustainOf(r) > s0 ? 10 * Math.min(1, (sustainOf(r) - s0) / -s0) : 0;
    const attrFix = u0 > unmetAttrs(r).length ? 15 : 0;
    return { ...c, dps_gain_pct: round(dg, 1), ehp_gain_pct: round(eg, 1), mana_fix: round(manaFix, 1), value: round(dg + eg + manaFix + attrFix, 2) };
  }).filter(Boolean);
  const chosen = pickMasteries(rows, count);
  return { chosen: chosen.map(({ node, name, effect, text, dps_gain_pct, ehp_gain_pct, mana_fix, value }) => ({ node, name, effect, text, dps_gain_pct, ehp_gain_pct, mana_fix, value })),
    probes: rows.length, reserve: count, top: [...rows].sort((a, b) => b.value - a.value).slice(0, 8).map(r => `${r.name}: ${r.text} (${r.value})`) };
}
// Mastery reserve = median masteries of the corpus norm group (ascendancy + skill family, falling back); 0 without norms.
export function masteryReserveFor(row, gem, cards = null, minGroup = 8) {
  try {
    const t = new Set(gem?.types ?? []);
    const family = t.has('Minion') || t.has('CreatesMinion') ? 'minion' : t.has('Attack') ? 'attack' : 'spell';
    const { norms } = chooseNormGroup({ cards: cards ?? undefined, ascendancy: row.ascendancy, family, minGroup });
    return Math.max(2, Math.min(10, Math.round(norms.masteries?.count?.median ?? 2)));
  } catch { return 2; }
}
// WP5b item 5: cluster jewels. Reserve = CLUSTER_RESERVE points when at least half of the corpus norm group uses
// cluster jewels (0 without norms). Candidates: the best-valued enchant + legal notables per size from the PoB data
// (design-cluster.mjs), each in the nearest reachable outer sockets; PoB probes them and the best positive one is kept.
export const CLUSTER_RESERVE = 12;
export function clusterReserveFor(row, gem, cards = null, minGroup = 8) {
  try {
    const t = new Set(gem?.types ?? []);
    const family = t.has('Minion') || t.has('CreatesMinion') ? 'minion' : t.has('Attack') ? 'attack' : 'spell';
    const { norms } = chooseNormGroup({ cards: cards ?? undefined, ascendancy: row.ascendancy, family, minGroup });
    return CLUSTER_RESERVE;
  } catch { return CLUSTER_RESERVE; }
}
let notableStatsMap = null;
const notableStats = (t, name) => {
  if (!notableStatsMap) notableStatsMap = new Map([...t.nodes.values()].filter(n => ['notable', 'keystone'].includes(n.type)).map(n => [n.name, n.stats]));
  return notableStatsMap.get(name) ?? null;
};
// c.nested (optional): a smaller cluster in the first inner socket c.inner_socket (a real tree node inside the outer
// subgraph). The socket sits on the ring between the outer notables, so the path to them allocates it; pob-edit refuses
// an explicit allocation of an allocated node. A layout where the path misses the socket fails in PoB ("not allocated")
// and the probe drops that variant.
export const withCluster = (changes, c) => ({ ...changes, tree: { ...changes.tree, allocate: [...changes.tree.allocate, c.socket] },
  jewels: [...(changes.jewels ?? []), { node: c.socket, text: clusterText(c), allocate: c.notables.map(n => n.name) },
    ...(c.nested ? [{ node: c.inner_socket, text: clusterText(c.nested), allocate: c.nested.notables.map(n => n.name) }] : [])] });
// WP11: the alternative to a cluster is the same reserve spent on ordinary tree nodes (alt = tree grown without the
// cluster reserve). Gains are measured against it; a cluster is taken only when it beats the tree.
function probeClusters({ file, base, alt, t, row, axes, budget, concurrency, reserve, sockets = 2 }) {
  const altText = `the same ${reserve} points on ordinary tree nodes (greedy axis tree)`;
  if (reserve <= 0) return { chosen: null, probes: 0, reason: 'no cluster reserve (corpus norm below 50% or no norms)',
    layer: layerRecord('cluster', false, null, 'points stay on the tree', 'corpus norm group uses cluster jewels in < 50% of builds (or no norms): no points reserved', { decided_by: 'no_option' }) };
  const cls = t.classes.find(c => c.name === row.class);
  const allocated = new Set(base.tree.allocate.map(Number).filter(id => !t.nodes.get(id)?.ascendancy));
  allocated.add(cls.start);
  const shield = (base.replace_items ?? []).some(i => i.slot === 'Weapon 2' && /Shield|Buckler/.test(i.text));
  const cands = clusterCandidates({ family: ['caster', 'minion'].includes(row.family) ? null : row.family, shield, valueOf: s => B.nodeValue(s, axes, { family: row.family }).value, notableStats: n => notableStats(t, n) });
  const near = outerClusterSockets(t).map(id => ({ id, path: connectOne(t, cls, allocated, id, null) })).filter(s => s.path)
    .sort((a, b) => a.path.cost - b.path.cost || a.id - b.id).slice(0, sockets);
  const single = cands.flatMap(c => near.filter(s => s.path.cost + c.points <= reserve).map(s => ({ ...c, socket: s.id, socket_cost: s.path.cost })));
  // Nested: the best outer cluster with sockets + the best smaller cluster in its first inner socket, when it fits.
  const nested = nestedCandidates(cands).flatMap(c => near.filter(s => s.path.cost + c.points <= reserve).map(s => ({ ...c, socket: s.id, socket_cost: s.path.cost, inner_socket: innerClusterSockets(t, s.id, c.size)[0] })))
    .filter(v => v.inner_socket != null);
  const variants = single; // Nested inner-socket layouts are omitted in the stable preset until replay is verified.
  if (!variants.length) return { chosen: null, probes: 0, reason: `no outer cluster socket within ${reserve} points`, layer: layerRecord('cluster', false, null, altText, `no outer cluster socket within ${reserve} points`, { decided_by: 'no_option' }) };
  const res = batch(file, [alt, ...variants.map(v => withCluster(base, v))], budget, concurrency);
  const r0 = res.get?.(alt);
  if (!r0 || r0.error) return { chosen: null, probes: 0, reason: 'budget', layer: layerRecord('cluster', false, null, altText, 'not probed: calculation budget', { decided_by: 'budget' }) };
  const v0 = valueOf(r0);
  const rows = variants.map(v => {
    const r = res.get(withCluster(base, v));
    if (!r || r.error) return null;
    const g = layerGain(valueOf(r), v0);
    return { ...v, dps_gain_pct: g.dps_pct, ehp_gain_pct: g.ehp_pct, gain: g.total };
  }).filter(Boolean).sort((a, b) => b.gain - a.gain || a.socket_cost - b.socket_cost);
  const brief = v => `${v.size} ${v.name} @${v.socket} [${v.notables.map(n => n.name).join(', ')}]${v.nested ? ` + ${v.nested.size} ${v.nested.name} @${v.inner_socket} [${v.nested.notables.map(n => n.name).join(', ')}]` : ''} (${v.gain})`;
  const best = rows[0]?.gain > 0 ? rows[0] : null;
  const top = rows[0] ? { dps_pct: rows[0].dps_gain_pct, ehp_pct: rows[0].ehp_gain_pct, total: rows[0].gain } : null;
  const layer = layerRecord('cluster', !!best, top, altText, best ? `best of ${rows.length} cluster variants beats the tree: ${brief(best)}`
    : rows.length ? `best of ${rows.length} cluster variants (${brief(rows[0])}) does not beat the same points on the tree` : 'no cluster variant ran', { decided_by: rows.length ? 'pob_probe' : 'budget' });
  return { chosen: best, probes: rows.length, reserve, top: rows.slice(0, 6).map(brief), reason: best ? null : 'no cluster variant beat the same points on the tree', layer };
}
const withMasteries = (changes, chosen) => chosen.length ? { ...changes, tree: { ...changes.tree, masteries: chosen.map(c => ({ node: c.node, effect: c.effect })) } } : changes;

// Support probes: every compatible support added alone; returns sorted gains.
// A support that turns the skill into a totem, trap or mine changes how the build is played: only when builds of the
// skill do that, or the skill is such a delivery already.
function supportPool(g, request, gems, hints = null) {
  const wanted = new Set((hints?.supports ?? []).filter(h => h.own > 0).map(h => h.name)), native = ['SummonsTotem', 'Trapped', 'RemoteMined'].some(x => g.types.includes(x));
  const types = new Set([...g.types, ...g.minion_types]);
  const out = [], excluded = {};
  for (const s of gems.values()) {
    if (!s.is_support || !s.pob_known || s.eligibility !== 'released_in_client') continue;
    const tags = s.pob_tags ?? {};
    const why = tags.awakened ? 'awakened' : tags.exceptional || tags.low_max_level ? 'exceptional' : tags.trigger ? 'trigger'
      : (tags.totem || tags.trap || tags.mine) && !native && (request.constraints?.exclude_delivery_supports || !wanted.has(s.name)) ? 'delivery_changes_buttons' : null;
    if (why) { excluded[why] = (excluded[why] ?? 0) + 1; continue; }
    const c = supportCompatible(s, types, { fromGem: true });
    if (!c.ok) { excluded[c.reason] = (excluded[c.reason] ?? 0) + 1; continue; }
    out.push(s);
  }
  return { pool: out, excluded };
}
// Probe order when the pool exceeds the cap: supports sharing more tags with the skill first (tags are PoB gem tags).
export function capSupports(pool, g, cap, context = {}) {
  if (pool.length <= cap) return { pool: orderByModel(pool,s=>({kind:'supports',label:s.name,context})), capped: 0 };
  const want = new Set([...g.tags, ...g.types.map(x => x.toLowerCase()), ...g.minion_types.map(x => x.toLowerCase())]);
  // S1j frozen run exposed minion shortlist loss; retain its original order.
  const actionTags=new Set(g.minion_types.length?[]:['spell','attack'].filter(k=>want.has(k)));
  const score = s => Object.keys(s.pob_tags ?? {}).reduce((v,k)=>v+(want.has(k)?actionTags.has(k)?4:1:0),0);
  const ranked = [...pool].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
  return { pool: orderByModel(ranked, s=>({kind:'supports',label:s.name,context}), {limit:cap}), capped: pool.length-cap };
}

// Match pinned granted-effect relations and the actually selected action.
export function authorActionIdentity(group,target,run,table=pobGems()) {
 const selected=(run.active_skills??[]).find(s=>s.main&&s.group===group.index);
 const source=group.gems.filter(x=>x.enabled!==false).map(gem=>({gem,data:table.get(gem.skill_id)??[...table.values()].find(y=>y.key===gem.gem_id||y.name===gem.name)})).find(x=>x.data&&(x.data.grantedEffectId===target.id||x.data.vaalGem&&x.data.secondaryGrantedEffectId===target.id));
 const same=!!source&&table.has(target.id)&&selected?.id===target.id;
 const selectedSource=group.gems.find(x=>x.enabled!==false&&table.get(x.skill_id)?.grantedEffectId===selected?.id);
 const adapted=selectedSource?group.gems.filter(x=>x.enabled!==false).map(x=>({name:x===selectedSource?target.name:x.name,level:x===selectedSource?Math.min(20,target.natural_max_level??20):x.level,quality:x===selectedSource?20:x.quality})):null;
 return {same_action:same,selected_effect:selected?.id??null,target_effect:target.id,source_effect:source?.data.grantedEffectId??null,relation:!same?'requires_provider_revalidation':source.data.grantedEffectId===target.id?'exact':'vaal_secondary',gems:same?group.gems.filter(x=>x.enabled!==false).map(x=>({name:x===source.gem?target.name:x.name,level:x===source.gem?Math.min(20,target.natural_max_level??20):x.level,quality:x===source.gem?20:x.quality})):null,adapted_gems:adapted};
}

// Plan revision 5: supports the corpus builds of this skill link are probed first and never capped (the stage budget
// truncates the probe list from the end), the rest keeps the tag order.
export function hintSupportOrder(pool, hints) {
  const share = new Map((hints?.supports ?? []).map(h => [h.name, h.share]));
  const hinted = pool.filter(s => share.has(s.name)).sort((a, b) => share.get(b.name) - share.get(a.name) || a.name.localeCompare(b.name));
  return { hinted, rest: pool.filter(s => !share.has(s.name)) };
}
function probeSupports({ file, base, g, request, gems, budget, concurrency, links, cap = 40, prior = null, hints = null }) {
  const all = supportPool(g, request, gems, hints), excluded = all.excluded;
  const split = hintSupportOrder(all.pool, hints);
  const component=targetDamage(request);
  // Preserve the component shortlist through the generic tag cap.
  const preferred=directedSupports(split.rest,request).filter(s=>!split.hinted.includes(s)).slice(0,Math.max(0,Math.min(14,cap-split.hinted.length)));
  split.hinted.push(...preferred);
  split.rest=split.rest.filter(s=>!preferred.includes(s));
  const capRest = capSupports(split.rest, g, Math.max(0, cap - split.hinted.length), {main_skill:g.name,ascendancy:request.ascendancy??null});
  const pool = [...split.hinted, ...capRest.pool], capped = capRest.capped;
  if (capped) excluded.capped_low_tag_overlap = capped;
  const mk = s => ({ ...base, skills: { ...base.skills, add_groups: base.skills.add_groups.map((gr, i) => i === 0 ? { ...gr, gems: [...gr.gems, gemSpec(s)] } : gr) } });
  // Reserve bounded verification from this existing quota, never add an unbounded probe phase.
  const initialQuota=budget.left();
  // Opt-in coverage tradeoff is explicit. Default shortlist is unchanged.
  const jointEnabled=request.support_joint_search??(!!component&&request.joint_search!==false);
  const verificationReserve=jointEnabled&&initialQuota>=24?7:prior?1:0;
  const res = batch(file, [base, ...pool.map(mk)], budget.sub(budget.left()-verificationReserve), concurrency);
  if (!res.get) return { chosen: prior?.gems.filter(x=>[...gems.values()].some(g=>g.is_support&&g.name===x.name)).map(x=>x.name)??[], chosen_gems:prior?.gems??null, probes: [], excluded, truncated: res.truncated, joint_replacements:[{status:'omitted_budget'}] };
  const focused=component&&pool.some(s=>searchDamage(request,res.get(mk(s)))>0);
  const damage=r=>focused?(searchDamage(request,r)??0):bestDps(r);
  const b0 = damage(res.get(base));
  // E2: a support whose PoB gain ignores a cost the rules can judge (Sacrifice life) is vetoed, with the reason kept.
  const probes = pool.map(s => { const r = res.get(mk(s)), veto = r && !r.error ? supportProbeVeto(s.name, r) : null; return { name: s.name, applied: !!r && !r.error && (r.applied_supports ?? []).some(a => a.name === s.name), dps: damage(r), error: r?.error ?? null, ...(veto ? { vetoed: veto.id, veto_evidence: veto.evidence } : {}) }; })
    .filter(p => p.applied).map(p => ({ ...p, gain_pct: b0 > 0 ? round((p.dps / b0 - 1) * 100, 1) : null })).sort((a, b) => b.dps - a.dps);
  const chosen = prior ? prior.gems.filter(x=>[...gems.values()].some(g=>g.is_support&&g.name===x.name)).map(x=>x.name) : [];
  const priorNames=[...chosen];
  for (const p of probes) { if (chosen.length >= links - 1) break; if (p.dps > b0 && !p.vetoed&&!chosen.includes(p.name)) chosen.push(p.name); }
  const combination = (names, preserve = false) => ({...base,skills:{...base.skills,add_groups:base.skills.add_groups.map((gr,i)=>i===0?{...gr,gems:[...(prior?prior.gems.filter(x=>![...gems.values()].some(g=>g.is_support&&g.name===x.name)):gr.gems),...names.map(n=>(preserve?prior?.gems.find(x=>x.name===n):null)??gemSpec([...gems.values()].find(x=>x.name===n&&x.is_support)))]}:gr)}});
  // Joint neighbours use only this stage's remaining allocation; never displace
  // a measured whole architecture with a sum of isolated gains.
  let whole=combination(chosen,true),wholeRun=JSON.stringify(chosen)===JSON.stringify(priorNames)?prior?.run??null:null;
  const jointEvidence=[];
  if(!wholeRun&&budget.left()>0){const v=batch(file,[whole],budget,concurrency);wholeRun=v.get?.(whole);}
  if(prior&&chosen.length>priorNames.length&&(!wholeRun||wholeRun.error||!chosen.every(n=>(wholeRun.applied_supports??[]).some(s=>s.name===n)&&!supportProbeVeto(n,wholeRun)))){
    chosen.splice(0,chosen.length,...priorNames);whole=combination(chosen,true);wholeRun=prior.run;
  }
  // Compare a complete isolated-ranked challenger before retaining an author link.
  if(prior&&budget.left()>0){
    const ranked=probes.filter(p=>p.dps>b0&&!p.vetoed).slice(0,links-1).map(p=>p.name);
    if(ranked.length===chosen.length){const c=combination(ranked),r=batch(file,[c],budget.sub(1),concurrency).get?.(c),applied=new Set((r?.applied_supports??[]).map(x=>x.name));
      if(r&&!r.error&&ranked.every(n=>applied.has(n)&&!supportProbeVeto(n,r))&&sustainOf(r)>=Math.min(0,sustainOf(wholeRun))&&bestDps(r)>bestDps(wholeRun)*1.01){chosen.splice(0,chosen.length,...ranked);whole=c;wholeRun=r;}
    }
  }
  const alternatives=probes.filter(p=>!p.vetoed&&p.dps>b0&&!chosen.includes(p.name)).slice(0,2);
  const proposals=[];
  for(let i=chosen.length-1;i>=0&&proposals.length<4;i--)for(const a of alternatives){const names=chosen.map((n,j)=>i===j?a.name:n);if(new Set(names).size===names.length)proposals.push(names);if(proposals.length>=4)break;}
  if(chosen.length>=2&&alternatives.length===2)proposals.push([...chosen.slice(0,-2),...alternatives.map(p=>p.name)]);
  const changes=jointEnabled&&verificationReserve>=7?proposals.map(names=>combination(names)):[];
  if(jointEnabled&&verificationReserve<7)jointEvidence.push({status:'omitted_budget',reason:'joint requires 24 calls for bounded shortlist and verification',limit:initialQuota});
  const compared=batch(file,changes,budget.sub(Math.min(5,Math.max(0,budget.left()-1))),concurrency);
  for(let i=0;i<changes.length;i++){
    const r=compared.get?.(changes[i]),names=proposals[i],applied=new Set((r?.applied_supports??[]).map(s=>s.name));
    const valid=!!r&&!r.error&&!!wholeRun&&!wholeRun.error&&names.every(n=>applied.has(n)&&!supportProbeVeto(n,r))&&sustainOf(r)>=Math.min(0,sustainOf(wholeRun));
    const replay=valid&&damage(r)>damage(wholeRun)*1.01&&budget.left()>0?batch(file,[changes[i]],budget.sub(1),concurrency).get?.(changes[i]):null;
    const accepted=!!replay&&!replay.error&&damage(replay)>damage(wholeRun)*1.01;
    jointEvidence.push({supports:names,status:r?(accepted?'accepted':valid?'no_meaningful_gain':'constraints_or_measurement_unknown'):'omitted_budget',selected_damage:r?selectedDamage(r):null,calculation_id:r?.calculation_id??null});
    if(accepted){chosen.splice(0,chosen.length,...names);whole=changes[i];wholeRun=replay;}
  }
  let refined=[];
  if(!focused&&!prior&&wholeRun&&!wholeRun.error&&chosen.length>1&&budget.left()>chosen.length*2+4){
    const ranked=[...new Set([...probes.filter(p=>p.dps>b0&&!p.vetoed).map(p=>p.name),...probes.filter(p=>!p.vetoed).map(p=>p.name)])];
    const limit=budget.sub(budget.left()-chosen.length),out=refineLink({batchOf:l=>batch(file,l,limit,concurrency),changes:whole,run:wholeRun,candidates:ranked,specOf:n=>gemSpec([...gems.values()].find(x=>x.name===n&&x.is_support)),budget:limit,accept:(n,r)=>!supportProbeVeto(n,r)});
    refined=out.steps;whole=out.changes;wholeRun=out.run;chosen.splice(0,chosen.length,...whole.skills.add_groups[0].gems.slice(1).map(x=>x.name));
  }
  const wholeDps=bestDps(wholeRun),removals=chosen.map(n=>combination(chosen.filter(x=>x!==n),!!prior&&wholeRun===prior.run));
  const verification=batch(file,removals,budget,concurrency);
  const marginals=chosen.map((name,i)=>{const r=verification.get?.(removals[i]);return {name,status:!r||r.error||!wholeRun||wholeRun.error?'unknown':wholeDps>bestDps(r)?'positive':'nonpositive',without_dps:r&&!r.error?bestDps(r):null,whole_dps:wholeRun&&!wholeRun.error?wholeDps:null};});
  return {base_dps:round(b0),chosen,chosen_gems:prior?whole.skills.add_groups[0].gems:null,calculation_id:wholeRun?.calculation_id??null,selected_damage:wholeRun?selectedDamage(wholeRun):null,origin:prior?'author_first_whole_comparison':'isolated_shortlist_whole_comparison',quota:{limit:initialQuota,reserved:verificationReserve,used:initialQuota-budget.left(),shortlist_omitted:res.truncated},ranked:probes.filter(p=>!p.vetoed).map(p=>p.name),refined,joint_replacements:jointEvidence,marginal_verification:marginals,usefulness_policy:'bounded whole-link replacements; positive damage does not certify strong or utility',probes:probes.slice(0,12),excluded,candidates:pool.length,truncated:res.truncated};
}

function utilityPools(gems) {
  const auras = [], hexes = [];
  for (const g of gems.values()) {
    if (g.is_support || !g.pob_known || g.eligibility !== 'released_in_client' || /Royale$/.test(g.id) || g.tags.includes('vaal')) continue;
    const t = new Set(g.types);
    if (t.has('Aura') && t.has('HasReservation') && !['Herald', 'Banner', 'Mark', 'RemoteMined', 'Trapped', 'Minion', 'CreatesMinion', 'SummonsTotem', 'Damage'].some(x => t.has(x))) auras.push(g);
    if (t.has('Hex') && t.has('AppliesCurse') && !t.has('Mark')) hexes.push(g);
  }
  return { auras, hexes };
}

function probeUtility({ file, base, request, gems, budget, concurrency, needCurse }) {
  const { auras, hexes } = utilityPools(gems);
  const blasphemy = [...gems.values()].find(g => g.is_support && g.name === 'Blasphemy' && g.pob_known);
  const auraChanges = auras.map(a => ({ a, c: withGroup(base, { label: 'Aura', slot: 'Gloves', gems: [gemSpec(a)] }) }));
  const hexChanges = needCurse ? hexes.map(h => ({ h, c: withGroup(base, { label: 'Curse aura', slot: 'Helmet', gems: [gemSpec(h), ...(blasphemy ? [gemSpec(blasphemy)] : [])] }) })) : [];
  const res = batch(file, [base, ...auraChanges.map(x => x.c), ...hexChanges.map(x => x.c)], budget, concurrency);
  if (!res.get) return { auras: [], curse: null, truncated: res.truncated };
  const damage=r=>targetDamage(request)?searchDamage(request,r)??0:bestDps(r);
  const r0 = res.get(base), d0 = damage(r0), e0 = r0?.output?.TotalEHP ?? 0;
  const auraRows = auraChanges.map(({ a, c }) => { const r = res.get(c); return { name: a.name, dps: damage(r), ehp: r?.output?.TotalEHP ?? 0, ok: !!r && !r.error }; }).filter(x => x.ok);
  const offence = auraRows.filter(x => x.dps > d0 * 1.02).sort((a, b) => b.dps - a.dps)[0] ?? null;
  const defence = auraRows.filter(x => x.name !== offence?.name && x.ehp > e0 * 1.02).sort((a, b) => b.ehp - a.ehp)[0] ?? null;
  const hexRows = hexChanges.map(({ h, c }) => { const r = res.get(c); return { name: h.name, dps: damage(r), ok: !!r && !r.error }; }).filter(x => x.ok).sort((a, b) => b.dps - a.dps);
  return { base_dps: round(d0), base_ehp: round(e0), offence: offence && { ...offence, gain_pct: round((offence.dps / d0 - 1) * 100, 1) }, defence: defence && { ...defence, gain_pct: round((defence.ehp / e0 - 1) * 100, 1) },
    curse: needCurse ? (hexRows[0] ? { name: hexRows[0].name, with: blasphemy ? 'Blasphemy' : null, gain_pct: d0 > 0 ? round((hexRows[0].dps / d0 - 1) * 100, 1) : null } : null) : undefined,
    aura_candidates: auraRows.length, hex_candidates: hexRows.length, truncated: res.truncated };
}

// ---------- evaluation ----------

function blueprintOf({ row, request, proto, sup, util, finalGroups, m }) {
  const g = proto.gem;
  const enablerParts = [];
  if (util.curse) enablerParts.push(`${util.curse.name}${util.curse.with ? ` + ${util.curse.with}` : ''}`);
  const clear = [];
  const t = new Set([...g.types, ...g.minion_types]);
  if (t.has('Minion') || t.has('CreatesMinion')) clear.push({ kind: 'minions', source: g.name, requires: [], status: 'engine_dps' });
  if (t.has('Area') && !t.has('Minion')) clear.push({ kind: 'skill_area', source: g.name, requires: [], status: 'engine_dps' });
  if (t.has('Projectile')) clear.push({ kind: 'projectiles', source: g.name, requires: [], status: 'engine_dps' });
  for (const e of m.explosions) clear.push({ kind: 'on_kill_explosion', source: e.source, requires: e.conditions ?? [], status: 'engine_reported_not_in_dps' });
  if (!clear.length) clear.push({ kind: 'single_target', source: g.name, requires: [], status: 'engine_dps' });
  return B.validateBlueprint({
    schema: B.BLUEPRINT_SCHEMA, id: row.id, class: row.class, ascendancy: row.ascendancy, request_source: request.source,
    damage_chain: { source: { skill: g.name, gem_id: g.id, types: g.types, minion_types: g.minion_types }, form: row.form, damage_types: row.damage_types,
      delivery_supports: sup.chosen, conversions: [], conditions: m.explosions.flatMap(e => e.conditions ?? []) },
    scaling_axes: proto.tree.axes.map(a => ({ axis: a.axis, weight: a.weight, notables: proto.tree.main_picks.filter(p => p.axes.includes(a.axis)).map(p => p.name) })),
    clear_mechanism: clear,
    defence_layers: [
      { layer: 'pool', detail: `life on every kit item + tree life nodes (${m.life} life, ${m.energy_shield} ES)` },
      { layer: 'resistances', detail: `kit resistances: fire ${m.resists.fire}, cold ${m.resists.cold}, lightning ${m.resists.lightning}, chaos ${m.resists.chaos}` },
      ...(util.defence ? [{ layer: 'mitigation', detail: `${util.defence.name} (+${util.defence.gain_pct}% EHP in probe)` }] : []),
      ...(proto.tree.ascendancy_picks.length ? [{ layer: 'recovery', detail: `ascendancy: ${proto.tree.ascendancy_picks.map(p => p.name).join(', ')} (recovery not separately modelled)` }] : [])
    ],
    resources: { mana_cost: m.mana_cost, mana_unreserved: m.mana_unreserved, mana_sustain_per_s: m.mana_sustain, reservation: [util.offence?.name, util.defence?.name, util.curse?.name].filter(Boolean), attributes_from: 'kit amulet/ring + class start' },
    uptime: { buttons_planned: m.buttons, pressed: m.buttons_detail.skills, recast_on_duration: m.buttons_detail.recast_on_duration, auto: enablerParts },
    components: {
      core: [g.name, ...proto.tree.ascendancy_picks.filter(p => p.axes.some(a => a.startsWith('theme:'))).map(p => p.name)],
      implementation: [...sup.chosen, ...proto.tree.ascendancy_picks.filter(p => !p.axes.some(a => a.startsWith('theme:'))).map(p => p.name), ...enablerParts],
      replaceable: [...proto.kit.bases, ...[util.offence?.name, util.defence?.name].filter(Boolean)]
    },
    success_criteria: B.successCriteria(request),
    assumptions: [...request.assumptions, `generic rare kit, level ${kitLevelOf(request)} (tier ${KIT_LEVELS[kitLevelOf(request)].tier} mods from each base legal pool, at most ${KIT_LEVELS[kitLevelOf(request)].limit} filled affixes, ilvl 84, mid rolls), gems 20/20, no uniques; eldritch implicits (Exarch + Eater, tier 4 of 6, no Presence variants) on helmet/body/gloves/boots chosen by axis value; 5 kit flasks (utility automatic: Used when Charges reach full, charge sustain not modelled); masteries and one cluster jewel (PoB data enchant + legal notables), optionally with a smaller cluster in its inner socket, only where the corpus norm uses them and PoB shows a gain`, 'tree: three connected route strategies screened in PoB; heuristic prefilter, not exhaustive optimisation', 'core/implementation split is the generator plan, not an ablation result (run analyze ablate on the XML)'],
    not_modelled: ['clear speed (clear_score is a documented heuristic)', ...(m.explosions.length ? ['on-kill explosion damage is reported by PoB but not part of DPS'] : []), 'boss life per boss (TTK uses enemy database estimates)', 'rare item prices are band estimates over dated base prices (prices-model RARE_BANDS), not observations'],
    groups: finalGroups.map(gr => ({ label: gr.label, slot: gr.slot, gems: gr.gems.map(x => x.name) }))
  });
}

// Generic repairs after the first final run, each one engine-checked and reported:
//  1. attributes PoB reports as unmet -> the kit jewellery takes those attribute suffixes;
//  2. flask-free mana deficit (profile constraint) -> best aura that makes mana sustained (probed), else drop
//     the last-chosen (smallest probe gain) supports, at most two.
// Gems named in PoB attribute requirement warnings ("You do not meet the Strength requirement of Anger").
const unmetGemNames = r => [...new Set((r?.engine_warnings ?? []).map(w => /do not meet the (?:Strength|Dexterity|Intelligence) requirement of (.+?)\.?$/i.exec(w)?.[1]?.trim()).filter(Boolean))];
const unmetAttrs = r => [...new Set((r?.engine_warnings ?? []).map(w => /do not meet the (Strength|Dexterity|Intelligence) requirement/i.exec(w)?.[1]).filter(Boolean))].map(a => a.slice(0, 3).toLowerCase());
const sustainOf = r => coreMetrics.mana_sustain.read(r?.output ?? {});
const cannotPay = r => { const o = r?.output ?? {}, pool = o.ManaCostPayablePool ?? o.ManaUnreserved; return o.ManaUnreserved < 0 || (pool != null && o.ManaCost != null && pool < o.ManaCost); };
// Attribute requirements of the plain prototype. Mana is repaired last, on the finished build (design-mana.mjs).
function repairPrototype({ file, row, request, t, gems, budget, state }) {
  let { final, finalChanges, proto } = state;
  const steps = [];
  const run1 = c => { budget.take(1); return runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: c }); };
  const need = unmetAttrs(final);
  if (need.length && budget.left() > 0) attributeRepair();
  return { steps, state: { final, finalChanges }, conditions: [] };
  function attributeRepair() {
  const p2 = prototypeChanges(row, request, t, gems, { needAttrs: need, mana: proto.mana ?? {} });
  // The amulet keeps an anoint a repair put on it.
  const oldAm = finalChanges.replace_items.find(i => i.slot === 'Amulet'), an = currentAnoint(oldAm?.text);
  const items = p2.changes.replace_items.map(i => i.slot === 'Amulet' && an ? { ...i, text: withAnoint(i.text, an) ?? i.text } : i);
  const c2 = { ...finalChanges, replace_items: items };
  const r2 = run1(c2);
  steps.push({ step: 'attributes', need, resolved: !unmetAttrs(r2).length });
  finalChanges = c2; final = r2; proto.kit = p2.kit; proto.kitArgs = p2.kitArgs;
  // Second step: still unmet -> regrow the tree with an attribute axis for the missing attributes.
  const still = unmetAttrs(r2);
  if (still.length && budget.left() > 0) {
    const cl = proto.cluster?.chosen;
    const p3 = prototypeChanges(row, request, t, gems, { needAttrs: need, treeAttrs: still, reserve: (finalChanges.tree?.masteries ?? []).length + (cl ? CLUSTER_RESERVE : 0), force: [...new Set([...(proto.force ?? []),...jewelSocketForces(t,finalChanges)])], mana: proto.mana ?? {} });
    // Keep chosen masteries whose tree group is still allocated in the regrown tree, and the cluster socket.
    const groups = new Set(p3.changes.tree.allocate.map(id => t.nodes.get(Number(id))?.group));
    const keep = (finalChanges.tree?.masteries ?? []).filter(m => groups.has(t.nodes.get(Number(m.node))?.group));
    const c3 = { ...finalChanges, tree: { ...p3.changes.tree, allocate: [...new Set([...p3.changes.tree.allocate, ...(cl ? [cl.socket] : [])])], ...(keep.length ? { masteries: keep } : {}) } };
    const r3 = run1(c3);
    steps.push({ step: 'attribute_tree', need: still, resolved: !unmetAttrs(r3).length, dps_after: round(bestDps(r3)) });
    finalChanges = c3; final = r3; proto.tree = p3.tree;
  }
  // Third step (common practice, user statement 26.11.2026): utility gems outside the main group (movement,
  // optional defence, auras) are left under-levelled to meet attribute requirements. Main-group gems keep their level.
  const blocked = unmetGemNames(final);
  for (const name of blocked) {
    const at = (finalChanges.skills?.add_groups ?? []).flatMap((g, gi) => gi === 0 ? [] : g.gems.map((x, xi) => ({ gi, xi, x }))).find(o => o.x.name === name);
    if (!at) continue;
    for (const level of [16, 12, 8, 4, 1].filter(l => l < (at.x.level ?? 20))) {
      if (budget.left() <= 0) break;
      const groups = finalChanges.skills.add_groups.map((g, gi) => gi !== at.gi ? g : { ...g, gems: g.gems.map((x, xi) => xi === at.xi ? { ...x, level } : x) });
      const c4 = { ...finalChanges, skills: { ...finalChanges.skills, add_groups: groups } }, r4 = run1(c4);
      if (!unmetGemNames(r4).includes(name)) { steps.push({ step: 'underlevel_utility_gem', gem: name, level, resolved: !unmetAttrs(r4).length, dps_after: round(bestDps(r4)) }); finalChanges = c4; final = r4; break; }
    }
  }
  }
}

function probeOrdinaryJewels({file,final,base,t,proto,row,budget,concurrency,reserve}){
 const cls=t.classes.find(c=>c.name===row.class),allocated=new Set([cls.start,...base.tree.allocate.map(Number)]);
 const occupied=new Set((base.jewels??[]).map(j=>j.node));
 const valueOfNode=n=>{const v=B.nodeValue(n.stats,proto.tree.axes,{family:row.family});return {...v,value:v.value*(n.type==='normal'?0.3:1)};};
 const fill=(treeIds,points)=>{const extra=growTree(t,cls,{start:[cls.start,...treeIds],budget:points,valueOf:valueOfNode});return [...treeIds,...extra.allocate];};
 const alt={...base,tree:{...base.tree,allocate:fill(base.tree.allocate,reserve)}};
 const options=[];
 const sockets=[...t.nodes.values()].filter(n=>n.type==='jewel_socket'&&n.eligibility==='tree_defined'&&!occupied.has(n.id)).map(n=>({node:n.id,path:connectOne(t,cls,allocated,n.id,null)})).filter(x=>x.path&&x.path.added.length<=reserve).sort((a,b)=>a.path.added.length-b.path.added.length||a.node-b.node).slice(0,2);
 for(const socket of sockets)for(const jewel of ordinaryJewelTexts(proto.tree.axes,row.family)){
  const treeIds=[...new Set([...base.tree.allocate,...socket.path.added])];
  options.push({name:`${jewel.base} @${socket.node}`,changes:{...base,tree:{...base.tree,allocate:fill(treeIds,reserve-socket.path.added.length)},jewels:[...(base.jewels??[]),{node:socket.node,text:jewel.text}]}});
 }
 const probes=batch(file,[alt,...options.map(x=>x.changes)],budget,concurrency);
 const alternative=probes.get?.(alt);let best=null;
 if(alternative&&!alternative.error)for(const option of options){const r=probes.get(option.changes);if(!r||r.error)continue;const d=decideLayer(valueOf(r),valueOf(alternative));if(d.taken&&(!best||d.gain.total>best.gain.total))best={...option,final:r,gain:d.gain};}
 return {final:best?.final??(alternative&&!alternative.error?alternative:final),changes:best?.changes??(alternative&&!alternative.error?alt:base),layer:layerRecord('jewel',!!best,best?.gain??null,`${reserve} points on ordinary tree`,best?best.name:options.length?'No probed jewel beats the same points on ordinary tree':'No reachable legal jewel option',{decided_by:alternative?'pob_probe':'budget'})};
}

function evaluateArchitecture({ dir, row, request, t, gems, budget, concurrency, links, masteryReserve = 0, cards = null, priors = [] }) {
  row = { ...row }; delete row.kit_fill; delete row.kit_first; // the affix ranking belongs to this evaluation
  // WP11: the prototype's budget share is split into step caps; what a step leaves stays for the next steps/prototypes.
  // The tail keeps SCRATCH_TAIL_CALCS for finishPrototype: socket layout run, saved run, export replay, boss + rare
  // encounters (S1: a tail of 3 left a passed prototype without boss/rare metrics).
  const tailBudget=budget;
  const repairReserve=targetDamage(request)&&budget.left()>=160?14:0;
  budget=budget.sub(Math.max(0,budget.left()-SCRATCH_TAIL_CALCS-repairReserve));
  const S = budget.max;
  // design-budget.mjs: each step may spend what is left except the guaranteed share of the steps after it.
  const plan = stepPlan(S), part = id => budget.sub(plan.cap(id, budget.left()));
  const ctx = { batch: (f, l, b) => batch(f, l, b, concurrency), prototypeChanges, gemSpec, withGroup, CLUSTER_RESERVE };
  const file = classBase(dir, row.class, row.ascendancy, request.level);
  const clusterReserve = clusterReserveFor(row, gems.get(row.gem), cards);
  // Cluster layer: the reserve tree + cluster against the same points spent on ordinary nodes (altProto).
  const jewelReserve=3;
  const altProto = prototypeChanges(row, request, t, gems, { reserve: masteryReserve+jewelReserve });
  let proto = clusterReserve ? prototypeChanges(row, request, t, gems, { reserve: masteryReserve + clusterReserve+jewelReserve }) : altProto;
  const cluster = probeClusters({ file, base: proto.changes, alt: altProto.changes, t, row, axes: proto.tree.axes, budget: part('cluster'), concurrency, reserve: clusterReserve });
  if (cluster.chosen) proto.changes = withCluster(proto.changes, cluster.chosen);
  else proto = altProto;
  proto.cluster = cluster;
  const layers = [cluster.layer];
  const sup = probeSupports({ file, base: proto.changes, g: proto.gem, request, gems, budget: part('supports'), concurrency, links, hints: row.hints });
  const withSup = { ...proto.changes, skills: { add_groups: [{ ...proto.changes.skills.add_groups[0], gems: [gemSpec(proto.gem), ...sup.chosen.map(n => gemSpec([...gems.values()].find(x => x.name === n && x.is_support)))] }] } };
  const needCurse = proto.tree.enablers.includes('curse');
  const util = probeUtility({ file, base: withSup, request, gems, budget: part('utility'), concurrency, needCurse });
  // Final: add utilities; drop the defensive then the offensive aura if the main skill can no longer be paid for.
  const groupsFor = (useOff, useDef) => [
    ...(util.curse ? [{ label: 'Curse aura', slot: 'Helmet', gems: [{ name: util.curse.name, level: 20, quality: 20 }, ...(util.curse.with ? [{ name: util.curse.with, level: 20, quality: 20 }] : [])] }] : []),
    ...(useOff && util.offence ? [{ label: 'Aura', slot: 'Gloves', gems: [{ name: util.offence.name, level: 20, quality: 20 }] }] : []),
    ...(useDef && util.defence ? [{ label: 'Aura 2', slot: 'Boots', gems: [{ name: util.defence.name, level: 20, quality: 20 }] }] : [])];
  let final = null, finalChanges = null, dropped = [];
  for (const [off, def] of [[true, true], [true, false], [false, false]]) {
    finalChanges = { ...withSup, skills: { add_groups: packAuraGroups([...withSup.skills.add_groups, ...groupsFor(off, def)],gems) } };
    if (budget.left() <= 0) break;
    final = runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: finalChanges });
    budget.take(1);
    const o = final.output ?? {};
    if (!cannotPay(final) && !((o.LifeUnreserved ?? 1) <= 0)) break;
    dropped.push(def && util.defence ? util.defence.name : util.offence?.name);
  }
  if (!final) return { id: row.id, status: 'not_evaluated', reason: 'calculation budget exhausted' };
  // WP5b: spend the mastery reserve on PoB-probed mastery effects (after auras: mana sustain depends on them).
  // Two calculations of the step are kept for confirming the set and for the alternative tree.
  const masteryBudget = part('masteries');
  const masteries = probeMasteries({ file, base: finalChanges, request, t, budget: masteryBudget.sub(masteryBudget.left() - 2), concurrency, count: masteryReserve });
  if (masteries.chosen.length && masteryBudget.left() > 0) {
    const c = withMasteries(finalChanges, masteries.chosen);
    const r = runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: c });
    masteryBudget.take(1);
    if (!r.error) { finalChanges = c; final = r; } else masteries.chosen = [];
  }
  // WP11 masteries layer: the chosen effects against the same points on ordinary tree nodes (tree regrown without
  // the mastery reserve, cluster kept). Without chosen masteries the reserve goes back to the tree.
  if (masteryReserve > 0 && masteryBudget.left() > 0) {
    const p = prototypeChanges(row, request, t, gems, { reserve: jewelReserve+(cluster.chosen ? CLUSTER_RESERVE : 0) });
    const { masteries: _m, ...tree } = { ...finalChanges.tree, ...p.changes.tree, allocate: [...p.changes.tree.allocate, ...(cluster.chosen ? [cluster.chosen.socket] : [])] };
    const altC = { ...finalChanges, tree };
    masteryBudget.take(1);
    const altR = runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: altC });
    const altText = `the same ${masteryReserve} points on ordinary tree nodes`;
    if (altR.error) layers.push(layerRecord('masteries', masteries.chosen.length > 0, null, altText, `alternative failed in PoB: ${String(altR.error).slice(0, 120)}`, { decided_by: 'alternative_failed' }));
    else if (!masteries.chosen.length) {
      finalChanges = altC; final = altR; proto.tree = p.tree;
      layers.push(layerRecord('masteries', false, null, altText, `${masteries.reason ?? 'no mastery effect improved the prototype'}; reserve returned to the tree`,
        { decided_by: masteries.probes > 0 ? 'pob_probe' : masteries.reason === 'budget' ? 'budget' : 'no_option' }));
    } else {
      const d = decideLayer(valueOf(final), valueOf(altR));
      layers.push(layerRecord('masteries', d.taken, d.gain, altText, d.taken ? `${masteries.chosen.length} effects beat the tree${d.guard ? ` (${d.guard})` : ''}` : `${masteries.chosen.length} effects do not beat the tree: points returned to ordinary nodes`,
        { effects: masteries.chosen.map(m => `${m.name}: ${m.text}`) }));
      if (!d.taken) { finalChanges = altC; final = altR; proto.tree = p.tree; masteries.chosen = []; }
    }
  } else layers.push(layerRecord('masteries', false, null, 'points on the tree', masteryReserve > 0 ? 'not probed (calculation budget)' : 'corpus norm median masteries is 0: no reserve',
    { decided_by: masteryReserve > 0 ? 'budget' : 'no_option' }));
  proto.masteries = masteries;
  const jewelLayer=probeOrdinaryJewels({file,final,base:finalChanges,t,proto,row,budget:part('jewels'),concurrency,reserve:jewelReserve});
  final=jewelLayer.final;finalChanges=jewelLayer.changes;layers.push(jewelLayer.layer);
  const gear = probeKitFill({ ctx, file, final, finalChanges, proto, row, budget: part('gear') });
  ({ final, finalChanges } = gear); layers.push(...gear.layers);
  const repairs = repairPrototype({ file, row, request, t, gems, budget: part('repairs'), state: { final, finalChanges, proto } });
  ({ final, finalChanges } = repairs.state);
  // After the mana repair: utility gems use only what the main skill leaves.
  // Reservation on the tree: the nearest reservation efficiency notables forced into a regrown tree (points come from the
  // text-axis nodes), for auras the free reservation cannot hold.
  const reserveTree = c => {
    const cls = t.classes.find(x => x.name === row.class), alloc = new Set((c.tree?.allocate ?? []).map(Number));
    const routes = allocationRoutes(t, rootsFor(t, cls, alloc, null), alloc);
    const near = [...t.nodes.values()].filter(n => RESERVE_NODES.includes(n.name) && !n.ascendancy && n.eligibility === 'tree_defined' && !alloc.has(n.id) && routes.dist.get(n.id) > 0)
      .sort((a, b) => routes.dist.get(a.id) - routes.dist.get(b.id) || a.id - b.id);
    return [near.slice(0, 2), near.slice(0, 3)].filter((s, i, all) => s.length && (i === 0 || s.length > all[0].length))
      .map(s => ({ nodes: s.map(n => n.name), c: regrowWith({ ctx, row, request, t, gems, proto, finalChanges: c }, s.map(n => n.id)).c }));
  };
  const extra = probeUtilityGems({ ctx, file, final, finalChanges, proto, row, request, gems, budget: part('reserve') });
  ({ final, finalChanges } = extra); layers.push(...extra.layers);
  // WP11 kit layers on the finished kit: eldritch implicits, automatic flasks, anoint.
  let normAnoints = [];
  try { normAnoints = chooseNormGroup({ cards: cards ?? undefined, ascendancy: row.ascendancy, family: B.damageFormOf(proto.gem) === 'minion' ? 'minion' : proto.gem.types.includes('Attack') ? 'attack' : 'spell' }).norms.anoint.top.map(x => x.value); } catch { normAnoints = []; }
  const kit = probeKitLayers({ ctx, file, final, finalChanges, proto, row, budget: part('kit'), normAnoints, anointTaken: null });
  ({ final, finalChanges } = kit);
  layers.push(...kit.layers);
  // Plan revision 5: uniques corpus builds of the skill wear, each against the kit item of its slot (design-uniques).
  if (request.constraints?.uniques !== 'none' && (row.hints||request.constraints?.uniques==='catalog')) {
    const u = probeHintUniques({ ctx, file, final, finalChanges, row, request, budget: part('uniques'), proto, gems });
    ({ final, finalChanges } = u);
    proto.uniqueLines = u.unparsed ?? [];
    layers.push(...u.layers);
  }
  // WP11 item 4: keystones named by confirmed lab principles; the prior prunes or lets through, PoB decides.
  const pctx = priorContext(proto, final);
  const allocatedNames = (finalChanges.tree?.allocate ?? []).map(id => t.nodes.get(Number(id))?.name).filter(Boolean);
  const keystones = [...keystonePlan(priors, pctx, { allocated: allocatedNames }), ...hintKeystonePlan(row.hints, allocatedNames, priors)];
  if (keystones.length) {
    const pk = probePriorKeystones({ ctx, file, row, request, t, gems, budget: part('keystones'), state: { final, finalChanges, proto }, plan: keystones });
    ({ final, finalChanges } = pk.state);
    layers.push(...pk.layers);
  }
  // Auras the utility pass left out for reservation, on the finished build (after keystones such as Mind Over Matter).
  if (extra.reserveCandidates?.length) {
    const rp = probeReservePackages({ ctx, file, final, finalChanges, request, gems, budget: part('reservation'), candidates: extra.reserveCandidates, reserveTree });
    ({ final, finalChanges } = rp); layers.push(...rp.layers);
  }
  // The tree and the link are corrected on the real gear: both were chosen before it existed.
  {
    const polish = part('polish');
    const swap = probeMainVariant({ file, final, finalChanges, row, proto, request, gems, budget: polish, concurrency });
    ({ final, finalChanges } = swap); if (swap.layer) layers.push(swap.layer);
    const tree = polishTree({ ctx: { ...ctx, masteryCandidates }, file, final, finalChanges, t, row, proto, budget: polish.sub(Math.ceil(polish.left() * 0.6)) });
    ({ final, finalChanges } = tree); layers.push(...tree.layers);
    const link = refineLink({ measure:r=>{const v=valueOf(r);return targetDamage(request)?{...v,dps:searchDamage(request,r)??0}:v;}, batchOf: l => batch(file, l, polish, concurrency), changes: finalChanges, run: final, candidates: sup.ranked ?? [], specOf: n => gemSpec([...gems.values()].find(x => x.name === n && x.is_support)), budget: polish, accept: (n, r) => !supportProbeVeto(n, r), width: 10 });
    const gain = layerGain(valueOf(link.run), valueOf(final)); final = link.run; finalChanges = link.changes;
    layers.push(layerRecord('link_polish', link.steps.length > 0, gain, 'the link chosen before the gear', link.steps.map(x => `${x.by} instead of ${x.replaced} (+${x.gain.total}%)`).join(', ') || 'no exchange gains on the finished build', { steps: link.steps }));
    proto.tree.main_picks = finalChanges.tree.allocate.map(id => t.nodes.get(Number(id))).filter(n => n && !n.ascendancy && n.type === 'notable').map(n => ({ name: n.name, ...B.nodeValue(n.stats, proto.tree.axes, { family: row.family }) }));
  }
  // Uniques and a tree regrown for a keystone both take resistances away: repaired once, after the last of them.
  let manaStart = null;
  { const fixed = repairResists({ ctx, file, final, finalChanges, proto, row, budget });
    ({ final, finalChanges } = fixed); if (fixed.step) repairs.steps.push(fixed.step);
    // Before the attributes: a unique that goes back returns the attributes of its rare too.
    const paidSet = payableUniques({ ctx: { ...ctx, masteryCandidates }, file, row, request, t, gems, proto, budget, final, finalChanges });
    ({ final, finalChanges } = paidSet); manaStart = paidSet.start ?? null; if (paidSet.step) repairs.steps.push(paidSet.step);
    const met = repairAttributes({ ctx, file, final, finalChanges, proto, row, budget });
    ({ final, finalChanges } = met); if (met.step) repairs.steps.push(met.step);
    const paid = repairLifeCost({ ctx, file, final, finalChanges, proto, row, budget });
    ({ final, finalChanges } = paid); if (paid.step) repairs.steps.push(paid.step); }
  // Mana is paid for last: every step above chose by strength (a layer never turns a sustained build into a deficit).
  const mana = repairManaLast({ ctx: { ...ctx, masteryCandidates }, file, row, request, t, gems, proto, budget, final, finalChanges, cards, startRun: manaStart });
  ({ final, finalChanges } = mana); repairs.steps.push(...mana.steps);
  const reserve=Math.min(request.equipment_pairs?24:14,tailBudget.left()-SCRATCH_TAIL_CALCS);
  if(reserve>0&&request.joint_search!==false){
    const packages=probePackages({file,changes:finalChanges,run:final,gems,t,request,limit:reserve,
      batch:list=>batch(file,list,tailBudget.sub(reserve),concurrency)});
    if(packages){
      final=packages.run;finalChanges=packages.changes;
      repairs.steps.push({step:'joint_packages',...packages.evidence});
    }
  }
  sup.chosen = finalChanges.skills.add_groups[0].gems.slice(1).map(x => x.name);
  for (const [key, label] of [['offence', 'Aura'], ['defence', 'Aura 2']]) { const g = finalChanges.skills.add_groups.find(x => x.label === label); if (util[key] && g?.gems[0].name === 'Clarity') util[key] = { name: 'Clarity', gain_pct: null, purpose: 'mana sustain repair' }; }
  { const c = manaCondition(sustainOf(final), mana.rounds); if (c) repairs.conditions.push(c); }
  const activeNames=new Set(finalChanges.skills.add_groups.flatMap(g=>g.gems.map(x=>x.name)));
  for(const name of ['offence','defence','curse'])if(util[name]&&!activeNames.has(util[name].name))util[name]=null;
  const finalGroups = finalChanges.skills.add_groups.map(gr => typedGroup(gr, gems));
  proto.supportState=sup;proto.corpusCards=cards;
  const done = finishPrototype({ id: row.id, dir, file, final, finalChanges, request, row, budget:tailBudget, concurrency, proto, finalGroups, layers, links });
  const blueprint = blueprintOf({ row, request, proto, sup, util, finalGroups, m: done.metrics });
  return { ...done, blueprint, layers, main_variant_of: row.variant_of ?? null, prior_context: pctx, cluster_parts: clusterParts(proto.cluster?.chosen, clusterText), tree: { search_strategy:proto.tree.strategy,main_notables: proto.tree.main_picks.map(p => p.name), ascendancy: proto.tree.ascendancy_picks.map(p => p.name), unspent: proto.tree.unspent, enablers: proto.tree.enablers, forced: proto.tree.forced ?? [],
      cluster: proto.cluster?.chosen ? `${proto.cluster.chosen.size} ${proto.cluster.chosen.name} in socket ${proto.cluster.chosen.socket}: ${proto.cluster.chosen.notables.map(n => n.name).join(', ')}${proto.cluster.chosen.nested ? `; ${proto.cluster.chosen.nested.size} ${proto.cluster.chosen.nested.name} in inner socket ${proto.cluster.chosen.inner_socket}: ${proto.cluster.chosen.nested.notables.map(n => n.name).join(', ')}` : ''}` : null,
      cluster_probe: proto.cluster ? { probes: proto.cluster.probes, reserve: proto.cluster.reserve ?? 0, reason: proto.cluster.reason, top: proto.cluster.top } : null,
      masteries: proto.masteries?.chosen?.map(m => `${m.name}: ${m.text}`) ?? [], mastery_probe: proto.masteries ? { probes: proto.masteries.probes, reserve: proto.masteries.reserve, reason: proto.masteries.reason, top: proto.masteries.top } : null },
    supports: sup, utility: { ...util, dropped_for_mana: dropped.filter(Boolean) }, repairs: repairs.steps, conditions: repairs.conditions ?? [], kit_notes: proto.kit.notes };
}

// WP11 stage 1: a power layer the generator rejected by a PoB comparison must not return as a corpus-norm warning.
// The basics check only counts layers; the layer decision says why the count is what it is. Such a warning becomes a
// recorded decision ("rejected by calculation, gain vs alternative X%"). Only a layer whose record says it was
// decided by PoB probes (decided_by) is reconciled: with no option, no budget, or an author's seed nothing was
// compared, so the warning stands.
export const LAYER_OF_WARNING = { masteries_low: 'masteries', no_cluster_jewels: 'cluster', no_eldritch_implicits: 'eldritch', no_auto_flasks: 'flasks', no_anoint: 'anoint' };
export function reconcileFoundation(check, layers = []) {
  if (!check || !Array.isArray(check.warnings) || !check.warnings.length || !layers?.length) return check;
  const byLayer = new Map(layers.filter(l => l?.layer).map(l => [l.layer, l]));
  const kept = [], decided = [];
  for (const w of check.warnings) {
    const l = byLayer.get(LAYER_OF_WARNING[w.code]);
    if (!(l && l.taken === false && l.decided_by === 'pob_probe')) { kept.push(w); continue; }
    const total = l.gain_vs_alternative?.total;
    decided.push({ code: w.code, layer: l.layer, detail: w.detail,
      decision: `rejected by PoB calculation${total != null ? `: gain vs alternative ${total > 0 ? '+' : ''}${total}%` : ''} (alternative: ${l.alternative}); ${l.reason}` });
  }
  if (!decided.length) return check;
  const counts = { fail: kept.filter(x => x.severity === 'fail').length, warn: kept.filter(x => x.severity === 'warn').length, info: kept.filter(x => x.severity === 'info').length };
  return { ...check, warnings: kept, layer_decisions: decided, counts, status: counts.fail ? 'fail' : counts.warn ? 'warn' : 'ok' };
}

const typedGroup = (gr, gems) => ({ ...gr, gems: gr.gems.map(x => { const k = [...gems.values()].find(y => y.name === x.name); return { ...x, types: k && !k.is_support ? k.types : null, role: /Curse/i.test(gr.label ?? '') ? 'enabler_auto' : null }; }) });
// Narrow bounded repair: compare both alternatives, never remove the main action or item skills.
export function curseRepairVariants(build, gems, limit) {
  if (limit !== 1) return [];
  const catalog = new Map([...gems.values()].filter(g => !g.is_support && g.types?.includes('AppliesCurse')).map(g => [g.name,g]));
  const curses = build.groups.filter(g => g.enabled).flatMap(group => group.gems.filter(g => g.enabled && catalog.has(g.name)).map(gem => ({group,gem})));
  if (curses.length !== 2 || new Set(curses.map(x=>x.gem.name)).size !== 2 || curses.some(x=>x.group.source || x.group.index === build.main_socket_group)) return [];
  return curses.map(({group,gem}) => ({removed:gem.name,changes:{skills:{groups:[group.gems.length === 1 ? {group:group.index,enabled:false} : {group:group.index,remove_gems:[gem.index]}]}}}));
}
// Shared tail: save the prototype XML, encounters, hard filters, WP9 mechanic rules, WP5b foundation check.
function finishPrototype({ id, dir, file, final, finalChanges, request, row, budget, concurrency, proto, finalGroups, authorItems = false, layers = [], links = 6 }) {
  // Catalog uniques of a scratch kit: their own unmodelled lines are judged like author lines, the rest stays ours.
  const itemLines = () => authorItems || (proto.uniqueLines?.length ? proto.uniqueLines : false);
  // F10: the class socket table judges scratch kits only; a seed's author sockets are checked physically (feasibility).
  const items=new Map(readBuild(file).slots??[]);
  for(const item of finalChanges.replace_items??[])items.set(item.slot,item.text);
  // Scratch caps come from each slot item's base (one-hand/shield 3), not the slot name (audit #5).
  const socketFailures=socketGroupIssues(finalGroups,{physical:!!authorItems,items});
  const socketItems=[];
  // F10: author items keep their own sockets; rebuilding them from the groups wrote e.g. B-B-B-B-B on 4-socket gloves.
  for(const plan of authorItems?[]:physicalSocketPlans(finalGroups,loadGems())){
    const text=items.get(plan.slot);
    if(!text){socketFailures.push({code:'missing_socket_item',detail:`${plan.slot}: no item for the planned gems`});continue;}
    const packedText=socketedItemText(text,plan.sockets);
    if(packedText!==text)socketItems.push({slot:plan.slot,text:packedText});
  }
  if(socketItems.length&&budget.left()>0){
    const bySlot=new Map((finalChanges.replace_items??[]).map(x=>[x.slot,x]));socketItems.forEach(x=>bySlot.set(x.slot,x));
    finalChanges={...finalChanges,replace_items:[...bySlot.values()]};
    final=runPob({input:fs.readFileSync(file),scenario:'sustained',changes:finalChanges});budget.take(1);
  }else if(socketItems.length)socketFailures.push({code:'socket_layout_not_verified',detail:'No calculation budget to verify physical socket layout'});
  const xml = path.join(dir, 'prototypes', `${id}.xml`);
  fs.mkdirSync(path.dirname(xml), { recursive: true });
  if (fs.existsSync(xml)) fs.rmSync(xml);
  final=runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: finalChanges, saveXml: xml, full:true }); budget.take(1);
  let itemRepair=null;
  if(authorItems && proto.itemRepairVariants?.length===2 && budget.left()>=5){
    const original=fs.readFileSync(xml,'utf8'),attempts=[];
    for(const [i,v] of proto.itemRepairVariants.entries()){
      const target=path.join(dir,'repairs',`${id}-item-conflict-${i}.xml`);fs.mkdirSync(path.dirname(target),{recursive:true});
      if(fs.existsSync(target))fs.rmSync(target);
      const run=runPob({input:original,scenario:'sustained',changes:v.changes,saveXml:target,full:true});budget.take(1);
      const state=calculatedState({xml:fs.readFileSync(target,'utf8'),run,scenario:'sustained',authorItems});
      attempts.push({...v,run,target,valid:state.validation.valid});
    }
    const pick=attempts.filter(v=>v.valid&&!cannotPay(v.run)&&sustainOf(v.run)>=0&&selectedDamage(v.run).value>0).sort((a,b)=>selectedDamage(b.run).value-selectedDamage(a.run).value)[0];
    if(pick){fs.copyFileSync(pick.target,xml);final=pick.run;const replacements=new Map((finalChanges.replace_items??[]).map(v=>[v.slot,v]));for(const v of pick.changes.replace_items)replacements.set(v.slot,v);finalChanges={...finalChanges,replace_items:[...replacements.values()]};}
    itemRepair={removed:pick?.removed_mod??null,attempts:attempts.map(v=>({slot:v.slot,removed:v.removed_mod,removed_lines:v.removed_lines,valid:v.valid,calculation_id:v.run.calculation_id,damage:selectedDamage(v.run),mana:sustainOf(v.run),acquisition:v.acquisition})),basis:'two exact conflicting-affix deletions; acquisition and implicit sources not inferred'};
  }
  let curseRepair=null;
  if(authorItems && budget.left()>=5){
    const original=fs.readFileSync(xml,'utf8'),variants=curseRepairVariants(readBuild(xml),loadGems(),final.output?.EnemyCurseLimit);
    const attempts=[];
    for(const [i,v] of variants.entries()){
      const target=path.join(dir,'repairs',`${id}-curse-${i}.xml`);fs.mkdirSync(path.dirname(target),{recursive:true});
      if(fs.existsSync(target))fs.rmSync(target);
      const run=runPob({input:original,scenario:'sustained',changes:v.changes,saveXml:target});budget.take(1);
      attempts.push({...v,run,target});
    }
    const pick=attempts.filter(v=>!v.run.error&&!cannotPay(v.run)&&sustainOf(v.run)>=0&&bestDps(v.run)>0&&!unmetAttrs(v.run).length).sort((a,b)=>bestDps(b.run)-bestDps(a.run))[0];
    if(pick){fs.copyFileSync(pick.target,xml);final=pick.run;const now=readBuild(xml);finalGroups.splice(0,finalGroups.length,...now.groups.filter(g=>g.enabled&&!g.source).map(g=>typedGroup({...g,main:g.index===now.main_socket_group,gems:g.gems.filter(x=>x.enabled)},loadGems())));}
    if(attempts.length)curseRepair={removed:pick?.removed??null,attempts:attempts.map(v=>({removed:v.removed,calculation_id:v.run.calculation_id,damage:bestDps(v.run),mana:sustainOf(v.run)})),basis:'exact XML alternatives; external curse providers not assumed'};
  }
  let joint=null,refinementFallback=null;
  // Joint search is on by default since the S7 equal-limit comparison of 25.11.2026 (improved, no regressions); request.joint_search:false or --no-joint-search turns it off.
  if(request.joint_search!==false&&budget.left()>=((cannotPay(final)||sustainOf(final)<0)?21:15)){
    const cap=Math.min(32,budget.left()-((cannotPay(final)||sustainOf(final)<0)?11:5));
    const originalXml=fs.readFileSync(xml,'utf8'),originalFinal=final;let charged=0;
    try{
      const result=searchBuild({file:xml,out:path.join(dir,'joint-search',id),budgetCalcs:cap,width:3,rounds:3,gems:loadGems(),cards:proto.corpusCards??readCards(),...(proto.tree?.axes?{axes:proto.tree.axes}:{}),maxChaos:Number.isFinite(request.budget?.amount)?0:null});
      budget.take(result.budget.used);charged=result.budget.used;joint={gain:result.gain,used:result.budget.used,limit:cap,pareto:result.pareto,report:path.relative(projectRoot,path.join(dir,'joint-search',id,'report.json'))};
      if(result.gain>0&&result.result_valid&&(!targetDamage(request)||(searchDamage(request,result.resultRun)??-1)>=(searchDamage(request,final)??0))){refinementFallback={final:originalFinal,groups:structuredClone(finalGroups)};fs.copyFileSync(path.join(projectRoot,result.result_xml),xml);final=result.resultRun;const now=readBuild(xml);finalGroups.splice(0,finalGroups.length,...now.groups.filter(g=>g.enabled&&!g.source).map(g=>typedGroup({...g,main:g.index===now.main_socket_group,gems:g.gems.filter(x=>x.enabled)},loadGems())));}
    }catch(e){if(e.stopped)throw e;if(!charged)budget.take(cap);fs.writeFileSync(xml,originalXml);final=originalFinal;joint={error:e.message,used:charged||cap,limit:cap};}
  }
  let architectureRepair=null;
  // Architecture repair is a delivery safeguard for every prototype. Scratch builds can
  // select a unique such as Kaom's Heart and then discover that planned groups do not fit
  // its physical sockets. The same PoB validation gate still decides eligibility.
  if(budget.left()>=4){
    const original=fs.readFileSync(xml,'utf8'),gems=loadGems();
    const required=Object.values(request.minimum_requirements??{}).some(v=>v!=null)||Object.values(request.mandatory??{}).some(v=>v===true);
    const model=resourceModel(final.output),deficit=['mana','life','es'].some(k=>model[k]?.cost_per_s>0&&model[k].net<0);
    const initialState=calculatedState({xml:original,run:final,scenario:'sustained',authorItems}),structural=initialState.validation.valid===false,resourceFailure=initialState.checks.resources.status==='fail';
    if(required||deficit||structural||resourceFailure){
      const plans=architectureRepairPlans({xml:original,run:final,gem:proto.gem,gems,request,resourceFailure,selfDegen:initialState.checks.resources.self_degen_resource??null}),attempts=[];
      for(const [i,plan]of plans.slice(0,Math.min(2,budget.left()-3)).entries()){
        const target=path.join(dir,'repairs',`${id}-architecture-${i}.xml`);fs.mkdirSync(path.dirname(target),{recursive:true});if(fs.existsSync(target))fs.rmSync(target);
        try{
          const run=runPob({input:original,scenario:'sustained',changes:plan.changes,saveXml:target,full:true});budget.take(1);
          const state=calculatedState({xml:fs.readFileSync(target,'utf8'),run,scenario:'sustained',authorItems:false});
          atomicJson(target+'.state.json',state);
          const m=resourceModel(run.output),knownMin={life:run.output.Life,weakest_max_hit:Math.min(...['Physical','Fire','Cold','Lightning','Chaos'].map(k=>run.output[k+'MaximumHitTaken']??-Infinity))};
          const eligible=state.validation.valid&&state.checks.resources.status==='pass'&&['mana','life','es'].every(k=>!(m[k].cost_per_s>0&&m[k].net<0))&&Object.entries(request.minimum_requirements??{}).filter(([k])=>k in knownMin).every(([k,v])=>v==null||knownMin[k]>=v)&&selectedDamage(run).value>0;
          attempts.push({...plan,target,run,state,eligible});
        }catch(e){if(e.stopped)throw e;attempts.push({...plan,target,error:e.message,eligible:false});}
      }
      const priority=request.preferences?.priority??'balanced';
      const val=a=>priority==='balanced'?balancedScore(selectedDamage(a.run).value,a.run.output.TotalEHP)??0:priority==='ehp'?a.run.output.TotalEHP:priority==='weakest_max_hit'?Math.min(...['Physical','Fire','Cold','Lightning','Chaos'].map(k=>a.run.output[k+'MaximumHitTaken']??0)):selectedDamage(a.run).value;
      const pick=attempts.filter(a=>a.eligible).sort((a,b)=>
        (searchDamage(request,b.run)??0)-(searchDamage(request,a.run)??0)||val(b)-val(a))[0];
      if(pick){fs.copyFileSync(pick.target,xml);final=pick.run;authorItems=false;const now=readBuild(xml);finalGroups.splice(0,finalGroups.length,...now.groups.filter(g=>g.enabled&&!g.source).map(g=>typedGroup({...g,main:g.index===now.main_socket_group,gems:g.gems.filter(x=>x.enabled)},gems)));}
      architectureRepair={selected:pick?.kind??null,attempts:attempts.map(a=>({kind:a.kind,changes:a.changes,xml:path.relative(projectRoot,a.target),calculation_id:a.run?.calculation_id??null,state_key:a.state?.key??null,eligible:a.eligible,failures:a.state?.validation.failures??null,resources:a.state?.checks.resources??null,error:a.error??null})),basis:'legal item pool, exact tree/resource alternatives; main damage link preserved, no cadence assumption'};
    }
  }
  // Roadmap 3: rares still unavailable in 3.30 (not legalizable from pinned data) get PoB-gated replacements; with a
  // request budget, unpriced author rares get priced proposals (market reference / craft estimate), reported and
  // applied only when request.rare_replacement.apply_budget is true. Unknown legality stays a reported unknown.
  const rareReplacement=replaceUnavailableRares({id,dir,xml,final,request,budget,authorItems,itemLines:itemLines(),legalization:proto.legalization??null});
  if(rareReplacement?.applied?.length&&rareReplacement.final_artifact){fs.copyFileSync(rareReplacement.final_artifact,xml);final=rareReplacement.final_run;}
  if(rareReplacement){delete rareReplacement.final_run;delete rareReplacement.final_artifact;}
  // Inactive item sets and orphan items of the author are delivered with the XML but never calculated: legacy base
  // implicit ranges are rewritten in place, anything else unavailable is removed (no PoB call; the active set is unchanged).
  let inactiveItems=null;
  try{const r=legalizeInactiveItemSets(fs.readFileSync(xml,'utf8'),{decode:decodeBuild});if(r.changed)fs.writeFileSync(xml,r.xml);inactiveItems=r.rows.length?{changed:r.changed,rows:r.rows}:null;}
  catch(e){inactiveItems={error:String(e.message).slice(0,200)};}
  const exported=verifyStateExport({state:calculatedState({xml:fs.readFileSync(xml,'utf8'),run:final,scenario:'sustained',authorItems:itemLines()}),expectedRun:final,scenario:'sustained'}); budget.take(1);
  final=exported.run; atomicJson(xml+'.state.json',exported.state);
  // Evidence is bound to the exported artifact, never to the earlier shortlist combination.
  const current = readBuild(xml), mainGroup = current.groups.find(g=>g.index===current.main_socket_group);
  const supportNames = new Set([...loadGems().values()].filter(g=>g.is_support).map(g=>g.name));
  const supports = (mainGroup?.gems??[]).filter(g=>g.enabled!==false&&supportNames.has(g.name));
  const finalSupportEvidence={policy:'shadow',state_key:exported.state.key,calculation_id:final.calculation_id,selection:final.selection,main_skill:final.main_skill,scenario:'sustained',selected_damage:selectedDamage(final),applied_supports:final.applied_supports,engine_warnings:final.engine_warnings,unparsed_custom_mods:final.unparsed_custom_mods,probes:[]};
  for(const support of supports){
    if(budget.left()<=2){finalSupportEvidence.probes.push({name:support.name,status:'unknown',reason:'omitted_budget'});continue;}
    const i=mainGroup.gems.indexOf(support)+1;
    const r=runPob({input:fs.readFileSync(xml),scenario:'sustained',changes:{skills:{groups:[{group:mainGroup.index,remove_gems:[i]}]}},full:true});budget.take(1);
    const without=selectedDamage(r),whole=selectedDamage(final);
    // Support utility from the same two full calculations (support-utility.mjs; no extra PoB call, never a strength claim).
    const status=without.value==null||whole.value==null?'unknown':whole.value>without.value?'positive':'damage_nonpositive_utility_unknown';
    finalSupportEvidence.probes.push({name:support.name,status,without,calculation_id:r.calculation_id,...(status==='damage_nonpositive_utility_unknown'?{utility:supportUtility({withOutput:final.output,withoutOutput:r.output,sameSelection:JSON.stringify(final.main_skill)===JSON.stringify(r.main_skill)})}:{})});
  }
  const itemLegality=generatorItemLegality(exported.state);
  let boss = null, rare = null;
  if (budget.left() >= 2) {
    boss = analyzeEncounter({ file: xml, spec: { enemy: 'map_boss', tier: request.map_tier, mods: [] }, concurrency });
    rare = analyzeEncounter({ file: xml, spec: { enemy: 'rare', tier: request.map_tier, mods: [] }, concurrency });
    budget.take(2);
  }
  const m = summarise(final, boss, rare, proto.gem, finalGroups, { authorItems: itemLines() });
  let failures = B.hardFilters(m, request);
  failures.push(...socketFailures);
  // Endgame main skill: at least min(5, links - 1) supports (user rule 26.11.2026, docs/BUILDING.md).
  { const need = Math.min(5, links - 1), main = finalGroups.find(g => g.main) ?? finalGroups[0], gemDb = loadGems();
    const n = (main?.gems ?? []).filter(x => [...gemDb.values()].some(y => y.name === x.name && y.is_support)).length;
    if (main && n < need) failures.push({ code: 'main_skill_supports_below_minimum', detail: `${n} supports on the main skill, ${need} required (${links}L)` }); }
  // Probe-stage marginal evidence is diagnostic only: it is not evidence about the transformed final XML.
  if(!exported.valid)failures.push({code:'export_not_verified',detail:JSON.stringify({differences:exported.differences,failures:exported.state.validation.failures})});
  // A prototype is never accepted with an item the 3.30 data proves unavailable; unknown legality stays reported.
  for(const row of itemLegality.unavailable)failures.push({code:'item_unavailable_in_league',slot:row.slot,detail:row.reasons.join(', ')});
  // Author items of a corpus seed: summarise counts only lines the author's build did not have (S1 A, delta); the author's
  // own lines are reported apart (author_unparsed_item_mods, PoB numbers a lower bound), not a generator kit error.
  // WP9 mechanic rules (curse for Profane Bloom, Blasphemy hex, curse limit, corpses...): fail = hard failure.
  let mechanics = null;
  try {
    mechanics = validatePrototype({ ...specFromInspect(inspectBuild(fs.readFileSync(xml)), final), ...(treeSpecFields(fs.readFileSync(xml, 'utf8')) ?? {}) });
    for (const c of mechanics.checks.filter(c => c.status === 'fail')) failures.push({ code: `mechanic_${c.id}`, detail: c.evidence ?? "" });
  } catch (e) { mechanics = { error: e.message.slice(0, 300) }; }
  if(failures.length&&refinementFallback&&budget.left()>=3){
    finalGroups.splice(0,finalGroups.length,...refinementFallback.groups);
    const rollback=finishPrototype({id,dir,file,final:refinementFallback.final,finalChanges,request:{...request,joint_search:false},row,budget,concurrency,proto,finalGroups,authorItems,layers,links});
    return {...rollback,joint_search:{...joint,rolled_back:true,failed_checks:failures}};
  }
  if(refinementFallback&&!failures.length){
    const current=readBuild(xml),supportNames=new Set([...loadGems().values()].filter(g=>g.is_support).map(g=>g.name));
    if(proto.supportState)proto.supportState.chosen=(finalGroups.find(g=>g.main)?.gems??[]).filter(g=>supportNames.has(g.name)).map(g=>g.name);
    if(proto.tree){const nodes=[...current.allocated].map(id=>loadTree().nodes.get(Number(id))).filter(Boolean);proto.tree.main_picks=nodes.filter(n=>!n.ascendancy&&n.type==='notable').map(n=>({name:n.name,axes:[],reqs:[]}));proto.tree.ascendancy_picks=nodes.filter(n=>n.ascendancy&&(n.type==='notable'||n.multiple_choice_option)).map(n=>({name:n.name,axes:[],reqs:[]}));proto.tree.unspent=Math.max(0,(final.budget?.passive_available??0)-(final.budget?.passive_used??0));}
  }
  // WP5b: build basics vs corpus norms of the ascendancy (warnings only; norms describe guides, not the optimum).
  let foundation = null;
  try { const fr = foundationReport({ file: xml, ascendancy: row.ascendancy ?? null }); foundation = { ...reconcileFoundation(fr.check, layers), norm_group: fr.norm_group, profile: fr.foundation }; }
  catch (e) { foundation = { error: e.message.slice(0, 300) }; }
  return { id, status: failures.length ? 'rejected' : 'passed', failures, metrics: m, architecture_repair:architectureRepair,final_support_evidence:finalSupportEvidence,item_legality:itemLegality,rare_replacement:rareReplacement,inactive_item_sets:inactiveItems,item_repair:itemRepair,curse_repair:curseRepair,joint_search:joint,xml: path.relative(projectRoot, xml),
    export_verification:{valid:exported.valid,key:exported.state.key,differences:exported.differences,state_file:path.relative(projectRoot,xml+'.state.json')}, calculation_id: final.calculation_id, encounters: { boss: boss?.calculation_id ?? null, rare: rare?.calculation_id ?? null },
    mechanics: mechanics && (mechanics.error ? mechanics : { valid: mechanics.valid, counts: mechanics.counts, flagged: mechanics.checks.filter(c => ['fail', 'warn'].includes(c.status)) }), foundation };
}

// Roadmap 3 driver (rare-replacement.mjs): PoB-gated replacements for rares still unavailable in 3.30 and, for a
// seed under a request budget, priced proposals for unpriced author rares. Each proposal is one full PoB run of
// the saved XML with the replaced item(s), judged by the same validation/resource/defence/main-link gate. A finish
// reserve stays for supports evidence, encounters and export. Returns null when nothing is targeted.
export const RARE_REPLACEMENT_RESERVE = 8;
function replaceUnavailableRares({ id, dir, xml, final, request, budget, authorItems, itemLines = authorItems, legalization }) {
  const rows = rareSlotLegality(readBuild(xml)), unavailable = rows.filter(r => r.status === 'unavailable_in_league');
  const opt = request.rare_replacement ?? {}, budgetMode = !!authorItems && Number.isFinite(request.budget?.amount) && opt.budget !== false && rows.length > 0;
  // Wave 4 (O): unknown-legality author rares of a seed (the generic kit is legal by construction) get a bounded
  // replacement attempt within the tie threshold; request.rare_replacement.unknown=false turns it off.
  const unknownRows = !budgetMode && authorItems && opt.unknown !== false ? rows.filter(r => r.status === 'unknown') : [];
  const unknownCalcs = Math.min(opt.unknown_calcs ?? 2, unknownRows.length * 2, Math.max(0, budget.left() - RARE_REPLACEMENT_RESERVE - unavailable.length * 2));
  if (!unavailable.length && !budgetMode && !unknownCalcs) return legalization?.slots?.length ? { schema: 'poe-rare-replacement/1', legalization: legalization.slots, slots: [], calcs: { used: 0, limit: 0 } } : null;
  // Budget mode: two single proposals plus one joint kit check (run only when the kit is fully priced and in budget).
  const want = opt.max_calcs ?? (unavailable.length * 2 + (budgetMode ? 3 : 0) + unknownCalcs);
  const maxCalcs = Math.max(0, Math.min(want, budget.left() - RARE_REPLACEMENT_RESERVE));
  const original = fs.readFileSync(xml, 'utf8');
  const baselineFailures = calculatedState({ xml: original, run: final, scenario: 'sustained', authorItems: itemLines }).validation.failures;
  let n = 0;
  const evaluate = changes => {
    const target = path.join(dir, 'repairs', `${id}-rare-${n++}.xml`); fs.mkdirSync(path.dirname(target), { recursive: true }); if (fs.existsSync(target)) fs.rmSync(target);
    const run = runPob({ input: original, scenario: 'sustained', changes, saveXml: target, full: true }); budget.take(1);
    return { run, state: calculatedState({ xml: fs.readFileSync(target, 'utf8'), run, scenario: 'sustained', authorItems: itemLines }), artifact: target };
  };
  // One option source with finalize: request.craft_pricing (or acquisition_mode / craft_estimates) or rare_replacement.craft_price.
  const craft = replacementCraftOptions(request);
  const go = (ctx, prices) => proposeRareReplacements({ file: xml, request: budgetMode ? request : { ...request, budget: null }, ctx, baseline: final, baselineFailures, evaluate, maxCalcs, applyBudget: opt.apply_budget === true,
    unknownTargets: unknownCalcs > 0, unknownCalcs, maxLoss: request.price_tie_break?.threshold ?? TIE_BREAK_DEFAULTS.threshold,
    craftPrice: craft ? craftPriceFor(craft, prices) : null });
  const report = withPriceContext(ctx => craft ? withCraftPrices(prices => go(ctx, prices)) : go(ctx, null));
  const out = { ...report, legalization: legalization?.slots ?? [], final_artifact: report.final?.artifact ?? null };
  if (out.final) out.final = { ...out.final, artifact: out.final.artifact ? path.relative(projectRoot, out.final.artifact) : null };
  return out;
}

// WP5b item 3: seeded prototype. The closest corpus build of the ascendancy (design-seed.mjs) keeps its tree, items,
// jewels, flasks, masteries and utility groups; its main group is replaced by the candidate skill with supports probed
// by PoB in the same socket group. No tree growth, no generic kit, no generator repairs: the basics are the author's.
export function groupRoles(groups, gems) {
  const byName = new Map([...gems.values()].map(x => [`${x.is_support ? 's' : 'a'}:${x.name}`, x]));
  const reservation = [], utility = [];
  for (const gr of groups) {
    const actives = gr.gems.map(y => byName.get(`a:${y.name}`)).filter(Boolean);
    const reserving = gr.gems.some(y => (byName.get(`s:${y.name}`)?.support_gem?.added_types ?? []).includes('HasReservation'));
    for (const a of actives) (reserving || a.types.includes('HasReservation') ? reservation : utility).push(a.name);
  }
  return { reservation, utility };
}
// WP11 stage 1: the steps after the support probe (final run, encounters, button estimate) must always be paid for,
// so the probe pool gets a sub-share and what the tail needs stays with the job. A share below the job minimum is
// reported as such instead of letting the job die half-way with "budget exhausted".
export const SCREEN_SHARE = 0.35;                       // F5: screening share of the architecture budget
export const SCRATCH_TAIL_CALCS = 5;
export const SEED_TAIL_CALCS = 4;                        // after supports: final run, group rewrite, tree trim, a repair
export const SEED_FINISH_CALCS = 4;                      // saved run, export replay, boss + rare; repairs reserve below
export const SEED_MIN_CALCS = 1 + SEED_TAIL_CALCS + SEED_FINISH_CALCS + 2; // config run + repairs tail + finish + two support probes
export const JOB_MIN_CALCS = { scratch: 0, seed: SEED_MIN_CALCS };
function evaluateSeeded({ dir, row, request, gems, budget, concurrency, links, seed }) {
  const totalShare=budget.left();
  // Finish (saved run, export replay, boss + rare encounters) keeps SEED_FINISH_CALCS: s1b, the group rewrite took the
  // former 3 and a passed seed (boss DPS 288k in s1) lost its encounter metrics.
  const tailBudget=budget; budget=budget.sub(Math.max(0,budget.left()-SEED_FINISH_CALCS));
  const id = `${row.id}--seed`;
  const file = seed.xml;
  const build = readBuild(file);
  const idx = seed.main_group ?? build.main_socket_group;
  const grp = build.groups[idx - 1];
  if (!grp) return { id, status: 'not_evaluated', reason: `seed ${seed.file}: main group ${idx} not found` };
  if (grp.source) return { id, status: 'not_evaluated', reason: `seed ${seed.file}: main group is granted by an item` };
  const g = gems.get(row.gem);
  const wc = weaponCompatible(slotItemText(fs.readFileSync(file, 'utf8')), g?.weapon_restrictions ?? []);
  if (!wc.ok) return { id, status: 'not_evaluated', reason: `seed ${seed.file}: the author's ${wc.weapon} cannot use ${row.skill} (weapon restrictions: ${g.weapon_restrictions.join(', ')})` };
  // Links: the seed group's own socket count (gems it held), capped by the request.
  const seedLinks = Math.max(2, Math.min(links, grp.gems.length));
  // WP11: the author's Configuration tab (charges, "been hit recently", enemy conditions, Pantheon) belongs to the
  // author's skill and play; the seed runs on PoB's new-build configuration like scratch prototypes (design-seed).
  if (totalShare < SEED_MIN_CALCS) return { id, status: 'not_evaluated', reason: `budget share ${totalShare} below the seed minimum of ${SEED_MIN_CALCS} calculations` };
  const defaults = runPob({ input: fs.readFileSync(classBase(dir, row.class, row.ascendancy, request.level)), scenario: 'sustained', full: true }).config ?? {};
  const authorRun = runPob({ input: fs.readFileSync(file), scenario: 'sustained', full: true });
  const author = authorRun.config ?? {};
  budget.take(1);
  // Reserve repair probes only for a stated requirement or an observed author resource deficit.
  // Taking two support probes from every healthy seed changes its chosen link and can create a deficit.
  const authorResources=resourceModel(authorRun.output);
  const repairReserve=Object.values(request.minimum_requirements??{}).some(v=>v!=null)||Object.values(request.mandatory??{}).some(v=>v===true)||['mana','life','es'].some(k=>authorResources[k].cost_per_s>0&&authorResources[k].net<0);
  if(repairReserve&&budget.left()>=SEED_TAIL_CALCS+2)budget=budget.sub(budget.left()-2);
  const actionIdentity=authorActionIdentity(grp,g,authorRun);
  const nc = neutralConfig(author, defaults, Object.keys(scenarios.sustained.config), pobConfigVars(), { sameAction: actionIdentity.same_action });
  const config = {...nc.config,...targetConfig(request),customMods:''};
  // Roadmap 3: author rares with a line the 3.30 data proves unavailable (legacy base implicit range, Synthesis,
  // zero-weight Eldritch) are legalized from pinned data before any probe, so every later run measures the legal
  // item; what cannot be legalized goes to the PoB-gated replacement in finishPrototype.
  const legalization=legalizeBuildItems(build);
  const legalItems=legalization.replace_items.length?{replace_items:legalization.replace_items}:{};
  let base = { config,selection:{character_level:request.level},...legalItems, skills: { remove_groups: [idx], add_groups: [{ label: 'Main', slot: grp.slot ?? 'Body Armour', main: true, gems: [gemSpec(g)] }] } };
  const seedSlots=new Map(build.slots);for(const x of legalization.replace_items)seedSlots.set(x.slot,x.text);
  const conflictSets=[...seedSlots].map(([slot,text])=>rareConflictDrops({slot,text})).filter(v=>v.length===2);
  const itemRepairVariants=conflictSets.length===1&&totalShare>=SEED_MIN_CALCS+2?conflictSets[0]:[];
  if(itemRepairVariants.length)budget=budget.sub(Math.max(0,budget.left()-itemRepairVariants.length));
  let supBudget = budget.sub(budget.left() - SEED_TAIL_CALCS);
  // Test the author's complete architecture before dismantling it for isolated probes.
  const supportSet=new Set([...gems.values()].filter(g=>g.is_support).map(g=>g.name));
  let linkGems=actionIdentity.gems??actionIdentity.adapted_gems??[];
  // A shared secondary damage action is optional only when the selected main action needs no provider.
  // This alternative keeps the measured supports; entity providers are never silently removed.
  const sourceNeeds=externalSourceNeeds(g.name);
  if(Array.isArray(sourceNeeds)&&sourceNeeds.length===0)linkGems=linkGems.filter(x=>supportSet.has(x.name)||x.name===g.name);
  const authorLink = authorLinkWithinLimit(linkGems, links, supportSet);
  let authorGems = authorLink.gems;
  let authorSupports = authorGems.filter(x => [...gems.values()].some(y => y.name === x.name && y.is_support));
  let sup = null, preservedGems = null;
  if (authorSupports.length >= Math.min(4, links-1) && authorGems.length <= links && supBudget.left() > 0) {
    let c = {...base,skills:{...base.skills,add_groups:[{...base.skills.add_groups[0],gems:authorGems}]}};
    let r = runPob({input:fs.readFileSync(file),scenario:'sustained',changes:c,full:true});supBudget.take(1);
    let applied = new Set((r.applied_supports??[]).map(x=>x.name));
    const applicable=authorGems.filter(x=>!supportSet.has(x.name)||applied.has(x.name)&&!supportProbeVeto(x.name,r));
    if(applicable.length<authorGems.length&&applicable.filter(x=>supportSet.has(x.name)).length>=Math.min(4,links-1)&&supBudget.left()>0){
      // Reopen the filtered link before using it as a prior: an unapplied minion Support
      // can still change upstream costs, so removing it is never treated as a free no-op.
      authorGems=applicable;authorSupports=authorGems.filter(x=>supportSet.has(x.name));
      c={...base,skills:{...base.skills,add_groups:[{...base.skills.add_groups[0],gems:authorGems}]}};
      r=runPob({input:fs.readFileSync(file),scenario:'sustained',changes:c,full:true});supBudget.take(1);
      applied=new Set((r.applied_supports??[]).map(x=>x.name));
    }
    if (!r.error && bestDps(r)>0 && authorSupports.every(s=>applied.has(s.name)&&!supportProbeVeto(s.name,r))) {
      const curseReserve=curseRepairVariants(build,gems,r.output?.EnemyCurseLimit).length;
      if(curseReserve){budget=budget.sub(Math.max(0,budget.left()-curseReserve));supBudget=budget.sub(budget.left()-SEED_TAIL_CALCS);}
      preservedGems=authorGems;
      sup={chosen:authorSupports.map(x=>x.name),probes:[],origin:'author_whole_architecture',calculation_id:r.calculation_id,selected_damage:selectedDamage(r),usefulness_policy:'shadow; joint architecture retained, marginal utility unknown',action_identity:actionIdentity};
      if(supBudget.left()>0){
        const searched=probeSupports({file,base,g,request,gems,budget:supBudget,concurrency,links:seedLinks,prior:{gems:authorGems,run:r}});
        preservedGems=searched.chosen_gems??authorGems;sup={...sup,...searched,action_identity:actionIdentity};
      }
    }
  }
  sup ??= probeSupports({ file, base, g, request, gems, budget: supBudget, concurrency, links: seedLinks });
  // The seed slot can block linked supports (an item that grants its own support or forbids others). Then probe the
  // group without a slot: PoB applies the gems' supports, the item's socketed-gem modifiers are lost (reported).
  if (!sup.chosen.length && (sup.probes?.length ?? 0) <= 1 && grp.slot) {
    const free = { config,selection:{character_level:request.level},...legalItems, skills: { remove_groups: [idx], add_groups: [{ label: 'Main', main: true, gems: [gemSpec(g)] }] } };
    const sup2 = probeSupports({ file, base: free, g, request, gems, budget: supBudget, concurrency, links: seedLinks });
    if (sup2.chosen.length) { base = free; sup = { ...sup2, slot_note: `supports did not apply in ${grp.slot} (item-granted/blocked); group moved off the item, its socketed-gem bonuses no longer count` }; }
  }
  let finalChanges = { ...base,config, skills: { ...base.skills, add_groups: [{ ...base.skills.add_groups[0], gems: preservedGems ?? [gemSpec(g), ...sup.chosen.map(n => gemSpec([...gems.values()].find(x => x.name === n && x.is_support)))] }] } };
  if (budget.left() <= 0) return { id, status: 'not_evaluated', reason: 'calculation budget exhausted after the support probe' };
  let final = runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: finalChanges });
  budget.take(1);
  // Buttons: every enabled group of the seed except its replaced main group, plus the new main group.
  const keptAll = build.groups.filter(x => x.enabled && x.index !== idx && !x.source).map(x => ({ ...(asciiLabel(x.label) ? { label: asciiLabel(x.label) } : {}), slot: x.slot, gems: x.gems.filter(y => y.enabled).map(y => ({ name: y.name,level:y.level,quality:y.quality })) }))
    // An author group whose gems are all disabled is an empty button, not a group (fix2 necro: "gems must list 1-12 gems").
    .filter(x => x.gems.length);
  // Groups that do not fit the slot item's physical sockets: hand-added level 1 / quality 0 gems go first, then whole
  // author groups of that slot, last first (S1: guardian/hiero seeds "too many gems in your Helmet/Weapon 2 slot"). The
  // new main group counts toward its slot but is never cut. Only when something was dropped or packed are all non-item
  // groups rewritten (author group flags are not carried; s1b: an unconditional rewrite cut an occultist seed's boss DPS
  // 951k -> 330k with no gem removed).
  const socketsOf = slot => { const p = parsePhysicalSockets(build.slots?.get(slot)); return p.status === 'pass' ? p.links.flat().length : null; };
  const trim = trimHandAddedGems([finalChanges.skills.add_groups[0], ...keptAll], socketsOf, { dropGroups: true });
  const kept = trim.groups.slice(1);
  let groups = packAuraGroups(trim.groups, gems);
  const rewrite = trim.dropped.length > 0 || (trim.dropped_groups?.length ?? 0) > 0 || groups.length < trim.groups.length;
  if (rewrite && budget.left() > 0) {
    finalChanges = { ...finalChanges, skills: { remove_groups: build.groups.filter(x => !x.source).map(x => x.index), add_groups: groups } };
    final = runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: finalChanges }); budget.take(1);
  } else { groups = trim.groups; if (rewrite) groups = [finalChanges.skills.add_groups[0], ...keptAll]; }
  // Seed repairs, one PoB run each from the job's share. Tree: the author's tree can exceed the points of the request
  // level; leaf nodes are trimmed (design-seed trimTreeLeaves; socketed jewel sockets are kept).
  const seedRepairs = [...(preservedGems && authorLink.dropped.length ? [{code:'seed_main_link_overflow',dropped:authorLink.dropped}] : []), ...(trim.dropped.length ? [{ code: 'seed_hand_added_gems', dropped: trim.dropped }] : []), ...(trim.dropped_groups?.length ? [{ code: 'seed_socket_overflow_groups', dropped: trim.dropped_groups }] : [])];
  const excess = (final.budget?.passive_used ?? 0) - (final.budget?.passive_available ?? Infinity);
  if (excess > 0 && budget.left() > 0) {
    const t = loadTree(), start = t.classes.find(c => c.name === build.class || t.nodes.get(c.start)?.class_start === build.class)?.start ?? null;
    const removed = trimTreeLeaves(t, build.allocated, excess, { start, keep: new Set(build.jewels.keys()) });
    if (removed.length) {
      finalChanges = { ...finalChanges, tree: { deallocate: removed.map(n => n.id), ...(removed.length < excess ? { allow_over_budget: true } : {}) } };
      final = runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: finalChanges }); budget.take(1);
    }
    seedRepairs.push({ code: 'seed_tree_trim', excess, removed: removed.map(n => ({ id: n.id, name: n.name, type: n.type })), short: Math.max(0, excess - removed.length) });
  }
  // Reservation: the author's auras were sized for the author's mana; while unreserved mana does not cover the new main
  // skill's cost, drop reserving utility groups (last first, never the main group).
  const manaShort = cannotPay;
  const dropped = [];
  for (const g of reservingGroups(groups, gems).map(i => groups[i])) {
    if (!manaShort(final) || budget.left() <= 0) break;
    groups = groups.filter(x => x !== g); dropped.push(g.label || g.gems[0]?.name);
    finalChanges = { ...finalChanges, skills: { remove_groups: build.groups.filter(x => !x.source).map(x => x.index), add_groups: groups } };
    final = runPob({ input: fs.readFileSync(file), scenario: 'sustained', changes: finalChanges }); budget.take(1);
  }
  if (dropped.length) seedRepairs.push({ code: 'seed_reservation_drop', dropped, mana_unreserved: final.output?.ManaUnreserved ?? null, mana_cost: final.output?.ManaCost ?? null, still_short: manaShort(final) });
  // A seed's mana deficit is not repaired by removing supports (docs/BUILDING.md): it stays a rejection or condition.
  const finalGroups = groups.map(gr => typedGroup(gr, gems));
  const proto = { gem: g,supportState:sup,itemRepairVariants,legalization };
  const done = finishPrototype({ id, dir, file, final, finalChanges, request, row, budget:tailBudget, concurrency, proto, finalGroups, authorItems: authorRun.unparsed_item_modifiers ?? true, links: seedLinks });
  // Buttons of a seeded build: PoB's own active-skill flags (BuildCard rule), since the author's groups carry triggers,
  // item-granted skills and utility gems the generator's type rule cannot see.
  try {
    const full = runPob({ input: fs.readFileSync(path.join(projectRoot, done.xml)), scenario: 'sustained', full: true });
    const flasks = (full.equipped_items ?? []).filter(i => /^Flask \d/.test(i.slot)).map(i => ({ slot: i.slot, name: i.name, base: i.base, rarity: i.rarity, text: build.slots?.get(i.slot) ?? '' }));
    const be = buttonEstimate(full.active_skills, flasks, { mageblood: (full.equipped_items ?? []).some(i => /^Mageblood/.test(i.name ?? '')) });
    if (be.estimate != null) { done.metrics.buttons = be.minimum + be.skills.utility.filter(s => s.reason !== 'vaal').length; done.metrics.buttons_detail = { source: 'pob_active_skill_flags', pressed: be.skills.pressed.map(s => s.name), utility: be.skills.utility.map(s => s.name), estimate: be.estimate, minimum: be.minimum, maximum: be.maximum }; }
  } catch { /* keep the type-rule count */ }
  // Kept groups: reservation (an active gem with the HasReservation type, or a support adding it, e.g. Blasphemy) vs
  // other utility (movement, guard, minions, triggered skills): only the former is "auras".
  const split = groupRoles(kept.filter(k => groups.includes(k)), gems);
  const blueprint = { schema: B.BLUEPRINT_SCHEMA, id, class: row.class, ascendancy: row.ascendancy, damage_chain: { source: { skill: g.name, gem_id: g.id, types: g.types, minion_types: g.minion_types }, form: row.form, damage_types: row.damage_types, delivery_supports: sup.chosen },
    resources: { reservation: split.reservation, utility: split.utility }, seed,
    assumptions: [`seeded from corpus build ${seed.file} (${seed.main_skill}, level ${seed.level}); its tree, items, jewels, flasks, masteries and utility groups are kept unchanged`, 'only the main group is replaced; tree/items are not re-optimised for the new skill (WP6)',
      `configuration: PoB new-build defaults (author inputs reset: ${nc.reset.join(', ') || '-'}${nc.kept.length ? `; not reset: ${nc.kept.join(', ')}` : ''}); author custom modifier blocks are kept`] };
  // Seed layers are the author's: reported as kept (present in the author build) or absent, not re-probed.
  const fp = done.foundation?.profile ?? {};
  const authorLayer = (layer, present, detail) => layerRecord(layer, !!present, null, 'not compared: the seed is evaluated as the author built it', present ? `author build: ${detail}` : 'absent in the author build', { decided_by: 'author_build' });
  const layers = [layerRecord('configuration', true, null, "author's Configuration tab", `reset to PoB new-build defaults: ${nc.reset.length} inputs${nc.reset.length ? ` (${nc.reset.slice(0, 12).join(', ')}${nc.reset.length > 12 ? ', ...' : ''})` : ''}`, { decided_by: 'author_build' }),
    authorLayer('cluster', fp.clusters?.total, `${fp.clusters?.total} cluster jewels`), authorLayer('masteries', fp.masteries?.count, `${fp.masteries?.count} masteries`),
    authorLayer('eldritch', fp.eldritch?.items, `${fp.eldritch?.items} items with eldritch implicits`), authorLayer('flasks', fp.flasks?.auto, `${fp.flasks?.auto} automatic flasks`), authorLayer('anoint', fp.anoint, fp.anoint)];
  // The seed is evaluated as the author built it (no generator repairs), so a mana deficit is stated as a condition.
  const manaCond = manaCondition(done.metrics?.mana_sustain, 0);
  return { ...done, blueprint, seed, layers, config_reset: nc, conditions: manaCond ? [manaCond] : [],
    budget_steps: { supports: { cap: supBudget.max, used: supBudget.used }, tail_reserved: SEED_TAIL_CALCS }, tree: { main_notables: [], ascendancy: [], unspent: null, enablers: [], source: 'corpus_seed' }, supports: sup, utility: { kept_groups: kept.map(x => x.label || x.gems[0]?.name).filter(Boolean), ...split }, repairs: seedRepairs, kit_notes: [`seed: ${seed.file}`] };
}

// Wave 3 (package I): bounded repair of one rejected corpus seed (design-seed-repair.mjs move table). Moves are
// change sets on the seed's delivered XML; each is screened by one counted PoB run; per failure code the best passing
// move (priority metric) is kept and the next code is screened on top of it. The final XML goes through
// finishPrototype (same gates: replay/export, sockets, main link, item legality, mechanics, encounters) with a
// fixed finish share, so no optional author repair can spend the repair budget. Returns { record, result|null }.
const BEFORE_DEFICIT = { mana_not_sustained: 'mana', cannot_pay_cost: 'cannot_pay', life_cost_not_sustained: 'life', es_cost_not_sustained: 'es' };
export function repairSeed({ r, job, dir, request, gems, budget, concurrency, links, metric, options, triage }) {
  const xmlAbs = path.resolve(projectRoot, r.xml), build = readBuild(xmlAbs), seedXml = fs.readFileSync(xmlAbs);
  const record = { ...triage, attempted: true, steps: [], chosen: [], outcome: null, calcs: { limit: budget.max, used: 0 } };
  const done = outcome => { record.outcome ??= outcome; record.calcs.used = budget.used; return { record, result: null }; };
  // The seed's own deficits / unmet requirements come from its failure codes (no extra run): a move must remove its
  // target and may not add another.
  const before = { deficits: new Set(r.failures.map(f => BEFORE_DEFICIT[f.code]).filter(Boolean)), unmet: new Set(r.failures.filter(f => f.code === 'requirements_unmet').flatMap(f => requirementNames(f.detail))) };
  const budgetChaos = Number.isFinite(request.budget?.amount) && /^chaos$/i.test(request.budget.currency ?? 'chaos') ? request.budget.amount : null;
  const itemCandidates = slot => withPriceContext(ctx => {
    const text = build.slots.get(slot); if (!text) return [];
    const s = slotCandidates({ file: xmlAbs, slot, text, legal: legalizeItemText(text, { slot }), ctx, budgetChaos, neighbourLimit: 1, uniqueLimit: 1, baseSwapLimit: 2 });
    record.steps.push({ step: 'item_pool', slot, candidates: s.candidates.map(c => ({ id: c.id, source: c.source, legality: c.legality })), omitted: s.omitted.filter(o => o.pool) });
    return s.candidates.filter(c => !['unavailable_in_league', 'fail'].includes(c.legality)).map(c => ({ ...c, price_confirmed: proposalConfirmed(c.price) }));
  }, { platform: request.platform ?? undefined, league: request.league ?? undefined });
  const tieThreshold = request.price_tie_break?.threshold ?? TIE_BREAK_DEFAULTS.threshold;
  const isItemCode = c => c === 'item_unavailable_in_league' || c === 'item_legality_fail';
  const valueOfRun = run => metric === 'ehp' ? run.output?.TotalEHP ?? null : metric === 'weakest_max_hit' ? Math.min(...['Physical', 'Fire', 'Cold', 'Lightning', 'Chaos'].map(k => run.output?.[k + 'MaximumHitTaken'] ?? Infinity)) : selectedDamage(run).value ?? null;
  let acc = {}, last = null, n = 0;
  for (const code of triage.targets) {
    for (const failure of [...r.failures, ...(triage.synthetic_failures ?? [])].filter(f => f.code === code)) {
      const moves = repairMoves({ code, failure, build, gems, evidence: r.final_support_evidence, itemCandidates, limit: options.moves_per_code });
      if (!moves.length) { record.steps.push({ code, slot: failure.slot ?? null, outcome: 'no_moves' }); return done('no_moves:' + code); }
      const screened = [];
      for (const move of moves) {
        const row = { code, move: move.move, detail: move.detail };
        record.steps.push(row);
        if (budget.left() < options.finish_calcs + 1) { row.skipped = 'omitted_budget'; continue; }
        const changes = mergeChanges(acc, move.changes);
        if (!changes) { row.skipped = 'conflicting_edit'; continue; }
        const target = path.join(dir, 'repairs', `${r.id}-seedrepair-${n++}.xml`);
        fs.mkdirSync(path.dirname(target), { recursive: true }); if (fs.existsSync(target)) fs.rmSync(target);
        let run; try { run = runPob({ input: seedXml, scenario: 'sustained', changes, saveXml: target, full: true }); } catch (e) { run = { error: String(e.message).slice(0, 200) }; }
        budget.take(1);
        const verdict = screenVerdict({ code, run, before, targetNames: code === 'requirements_unmet' ? requirementNames(failure.detail) : [] });
        Object.assign(row, { calculation_id: run.calculation_id ?? null, passed: verdict.passed, reasons: verdict.reasons, damage: round(verdict.value), mana_sustain: verdict.mana_sustain != null ? round(verdict.mana_sustain, 1) : null });
        if (verdict.passed) screened.push({ move, changes, run, target, value: valueOfRun(run) });
      }
      screened.sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity));
      // Wave 4 (O): item moves within the tie threshold prefer a replacement whose price can be confirmed (unique with a
      // poe.ninja line, complete craft estimate); every option here already passed the screen.
      const tie = move => move.detail?.price ? (proposalConfirmed(move.detail.price) ? 1 : 0) : null;
      const tb = isItemCode(code) && screened.length > 1 ? priceTieBreak(screened, { metric, threshold: tieThreshold, valueOf: x => x.value, ehpOf: x => x.run.output?.TotalEHP ?? null, confirmedOf: x => tie(x.move), idOf: x => x.move.detail?.id ?? x.move.move }) : null;
      const pick = tb ? tb.order[0] : screened[0];
      if (!pick) return done('no_passing_move:' + code);
      acc = pick.changes; last = pick;
      record.chosen.push({ code, move: pick.move.move, detail: pick.move.detail, calculation_id: pick.run.calculation_id ?? null, value: round(pick.value), strongest_value: round(screened[0].value), ...(tb ? { price_tie_break: tb.record } : {}) });
      // Later codes are judged against the state after this move.
      if (BEFORE_DEFICIT[code]) before.deficits.delete(BEFORE_DEFICIT[code]);
    }
  }
  if (!last) return done('no_moves');
  if (budget.left() < options.finish_calcs) return done('omitted_budget_finish');
  // Gates: the same finishPrototype as every prototype, on the moved XML, with no further search (joint search off)
  // and a fixed share (curse/architecture/rare repairs need more than the share and are skipped).
  const moved = readBuild(last.target), id = r.id + '--repair';
  const mainIndex = moved.main_socket_group, mainGems = moved.groups.find(g => g.index === mainIndex)?.gems.filter(x => x.enabled) ?? [];
  const finalGroups = moved.groups.filter(g => g.enabled && !g.source).map(g => typedGroup({ ...g, main: g.index === mainIndex, gems: g.gems.filter(x => x.enabled) }, gems));
  const proto = { gem: gems.get(r.blueprint.damage_chain.source.gem_id), supportState: null, itemRepairVariants: [], legalization: null };
  const seedLinks = Math.max(2, Math.min(links, mainGems.length));
  const finish = finishPrototype({ id, dir, file: last.target, final: last.run, finalChanges: {}, request: { ...request, joint_search: false }, row: job.row, budget: budget.sub(options.finish_calcs), concurrency, proto, finalGroups, authorItems: r.metrics?.author_unparsed_item_modifiers ?? true, links: seedLinks });
  const supportNames = new Set([...gems.values()].filter(g => g.is_support).map(g => g.name));
  const chosenSupports = (readBuild(path.join(projectRoot, finish.xml)).groups.find(g => g.index === mainIndex)?.gems ?? []).filter(x => x.enabled && supportNames.has(x.name)).map(x => x.name);
  const manaCond = manaCondition(finish.metrics?.mana_sustain, 0);
  record.calcs.used = budget.used;
  const ratio = (a, b) => Number.isFinite(a) && Number.isFinite(b) && b > 0 ? Math.round(a / b * 1000) / 1000 : null;
  const pct = (a, b) => Number.isFinite(a) && Number.isFinite(b) && b > 0 ? Math.round((a / b - 1) * 1000) / 10 : null;
  record.result = { id, status: finish.status, failures: finish.failures.map(f => f.code), metrics: { [metric]: finish.metrics?.[metric] ?? null, ehp: finish.metrics?.ehp ?? null }, ratio_to_seed: ratio(finish.metrics?.[metric], r.metrics?.[metric]),
    // Wave 4 (O): what the repair cost against the rejected seed (percent, negative = weaker; visible field).
    strength_cost: { metric, [metric + '_pct']: pct(finish.metrics?.[metric], r.metrics?.[metric]), ehp_pct: pct(finish.metrics?.ehp, r.metrics?.ehp) } };
  const result = { ...finish, blueprint: { ...structuredClone(r.blueprint), id }, seed: r.seed, layers: r.layers, config_reset: r.config_reset, conditions: manaCond ? [manaCond] : [], budget_steps: r.budget_steps, tree: r.tree,
    supports: { ...r.supports, chosen: chosenSupports, origin: 'seed_repair' }, utility: r.utility, repairs: [...(r.repairs ?? []), { code: 'seed_repair', from: r.id, moves: record.chosen }], kit_notes: [...(r.kit_notes ?? []), `seed repair of ${r.id}`],
    candidate: r.candidate, budget_share: { cap: budget.max, used: budget.used, metered: budget.spent() } };
  return { record, result };
}

// Wave 4 (O): price-class tie-break over the passing prototypes; the chosen one is moved to the head of the front
// when it is a front member (a dominated prototype is reported, never promoted). Returns the report record or null.
export function priceTieBreakReport(results, front, request) {
  const opt = request.price_tie_break ?? {}, priority = request.preferences?.priority ?? 'balanced';
  if (opt.enabled === false || priority === 'cost') return opt.enabled === false ? { applied: false, reason: 'disabled' } : { applied: false, reason: 'cost_priority' };
  const passed = results.filter(r => r.status === 'passed' && r.metrics);
  if (passed.length < 2) return { applied: false, reason: passed.length ? 'single_passing_prototype' : 'no_passing_prototype' };
  const tb = priceTieBreak(passed, { metric: priority, threshold: opt.threshold ?? TIE_BREAK_DEFAULTS.threshold, valueOf: r => r.metrics?.[priority] ?? null, ehpOf: r => r.metrics?.ehp ?? null,
    confirmedOf: r => confirmedPositions(r.budget?.complete_kit)?.confirmed ?? null });
  const chosen = tb.order[0], inFront = front.front.findIndex(x => x.id === chosen.id);
  if (tb.record.applied && inFront > 0) front.front.unshift(...front.front.splice(inFront, 1));
  return { ...tb.record, front_head: front.front[0]?.id ?? null, chosen_in_front: inFront >= 0,
    positions: passed.map(r => ({ id: r.id, ...(confirmedPositions(r.budget?.complete_kit) ?? { confirmed: null }) })) };
}

// ---------- run ----------
// WP11 coverage: every requested ascendancy gets an equal screening quota (diversity key inside it); slots an
// ascendancy cannot fill go to the best remaining rows of any ascendancy.
export function screenQuota(pool, ascendancies, screen, keyOf) {
  const quota = Math.max(1, Math.floor(screen / Math.max(1, ascendancies.length)));
  const picked = ascendancies.flatMap(a => B.diversify(pool.filter(r => r.ascendancy === a), quota, keyOf));
  const ids = new Set(picked.map(r => r.id));
  return [...picked, ...B.diversify(pool.filter(r => !ids.has(r.id)), Math.max(0, screen - picked.length), keyOf)];
}
export function screenResourceFailure(run) {
  if (!run || run.error) return 'pob_error';
  if ((run.engine_warnings ?? []).some(w => /not (?:have )?enough (?:Mana|Life|Energy Shield)|cannot afford|unable to pay|requirements? not met|do not meet the requirements|too many gems in .* slot|item has no sockets|cannot have sockets/i.test(String(w)))) return 'structural_or_payment_warning';
  return null;
}
export const JOB_WEIGHT = { scratch: 4, seed: 1 };
// EHP note: PoB TotalEHP averages hits over avoidance (block, evasion, suppression); when it exceeds the weakest
// max hit by far, the pool against one big hit is what the weakest max hit says, not EHP.
export function terminationReason(results,used,limit){
  const found=results.some(r=>r.status==='passed');
  const errors=results.filter(r=>r.status==='error').length;
  const omitted=results.filter(r=>r.status==='not_evaluated').length;
  const reason=used>=limit?'calculation_limit':errors?'technical_error':found?'valid_candidate':
    !results.length||omitted?'insufficient_coverage':
    results.some(r=>r.architecture_repair?.attempts?.length&&!r.architecture_repair.selected)?
      'bounded_repairs_exhausted':'candidate_pool_exhausted';
  return {reason,remaining:Math.max(0,limit-used),found,errors,omitted,incompatibility_proven:false};
}
export function prototypeFlags(m) {
  const flags = [];
  if (m?.ehp != null && m?.weakest_max_hit > 0 && m.ehp / m.weakest_max_hit > 20)
    flags.push('ehp_avoidance_dominated: EHP ' + Math.round(m.ehp) + ' is ' + Math.round(m.ehp / m.weakest_max_hit) + 'x the weakest max hit (block/evasion/suppression averaged); compare weakest max hit');
  if (m?.mana_sustain != null && m.mana_sustain < 0)
    flags.push('mana_deficit: ' + m.mana_sustain + '/s; continuous main-skill use is not sustained by mana; inspect the required summon/cast frequency');
  return flags;
}
export function generate({ request, limit = 6, screen = 24, budgetCalcs = 1000, concurrency = defaultConcurrency, out = null, links = 6, lab = true, onlyGems = null, seed = 'none', seedCards = () => null, novelty = true, checkpoint = null, noProgressLimit = 8, localPrices = null } = {}) {
  B.validateRequest(request);
  localPrices ??= request.local_prices ? importLocalQuotes(request.local_prices) : null;
  B.assertSupportedCriteria(request);
  marketContext({request,data:localPrices});

  const robustness=robustnessOptions(request);
  // Stage handoffs record project-relative XML paths; a CLI started outside the project root must still find them.
  request.local_base_xml=resolveBaseXml(request.local_base_xml);
  if(request.local_base_xml)return generateLocalPackages({request,localPrices,out,budgetCalcs,checkpoint});
  if (!Number.isSafeInteger(noProgressLimit) || noProgressLimit < 1) throw Error('noProgressLimit must be a positive integer');
  if (!['both', 'only', 'none'].includes(seed)) throw new Error('--seed must be both|only|none');
  // Plan revision 5: the main skill is the basis of a request; with no ascendancy named the lab chooses them itself.
  // A required ascendancy notable names its ascendancy.
  if (!request.classes.length && request.required_nodes?.length) {
    const ascOf = [...new Set(request.required_nodes.map(name => [...loadTree().nodes.values()].find(n => n.ascendancy && n.name?.toLowerCase() === name.toLowerCase())?.ascendancy).filter(a => B.ASCENDANCY_CLASS[a]))];
    if (ascOf.length) request.classes = ascOf.map(a => ({ class: B.ASCENDANCY_CLASS[a], ascendancy: a }));
  }
  if (!request.classes.length) {
    if (!request.skill) throw new Error('request needs the main skill (skill) or an ascendancy');
    request.classes = chooseAscendancies(request);
    if (!request.classes.length) throw new Error('no ascendancy could be chosen for ' + request.skill + '; name one');
  }
  if (request.required_nodes?.length) {
    const t0 = loadTree(), unknown = request.required_nodes.filter(name => request.classes.every(c => requiredNodeIds(t0, { required_nodes: [name] }, c.ascendancy).missing.length));
    if (unknown.length) throw new Error('required_nodes not found as a 3.30 keystone/notable of the tree or of the requested ascendancies: ' + unknown.join(', '));
  }
  const started = Date.now();
  const runId = `${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}-${slug(request.classes.map(c => c.ascendancy).join('-'))}`;
  const dir = path.resolve(out ?? path.join(projectRoot, 'research/lab/designs', runId));
  fs.mkdirSync(dir, { recursive: true });
  const planData=request.local_plans?(typeof request.local_plans==='string'?readJson(request.local_plans):request.local_plans):null;
  if(planData && (!localPrices || !Number.isFinite(request.budget?.amount) || request.budget.currency!=='chaos'))throw Error('Local plans require local_prices and explicit chaos budget');
  const planReserve=planData?(planData.plans??[]).reduce((n,p)=>n+4+(p.steps?.length??0),4):0;
  const reserveFinal = Number.isFinite(request.budget?.amount) ? limit*(4+planReserve) : 0;
  if (reserveFinal >= budgetCalcs) throw new Error('Calculation budget too small for final monetary-budget checks');
  const t = loadTree(), gems = loadGems(), budget = new Budget(budgetCalcs-reserveFinal), finalBudget = new Budget(reserveFinal);
  const journal = checkpoint ? generationCheckpoint(path.join(dir, 'checkpoint.json'), [budget, finalBudget], checkpoint) : null;
  const control = calculationControl({limit:budgetCalcs,used:journal?.engineUsed ?? 0,
    stopped:checkpoint?.stopped,stopFile:checkpoint?.stopFile,wallTimeMs:checkpoint?.wallTimeMs,
    save:used=>journal?.chargeEngine(used)});
  const progress = journal?.progress ?? {};
  journal?.chargeEngine(control.used);
  // Evaluated architectures are kept outside the controlled block so a limit/stop keeps them in the partial report.
  const results = [];
  const headroom = () => budgetCalcs - control.used;
  try { return withCalculationControl(control, () => {
  atomicJson(path.join(dir, 'request.json'), request);
  // 1. candidates (code), theme filter (relaxed when fewer than `limit` meet every requested theme)
  const cand = candidates(request, { gems, t });
  let pool = cand.rows.filter(r => (!onlyGems || onlyGems.includes(r.gem)) && requestedSkill(gems.get(r.gem), request));
  if (request.corpus_hints !== false) for (const r of pool) r.hints = hintsForRow(r, gems, t);
  const full = pool.filter(r => !r.themes_missing.length);
  const themeFilter = request.themes.length ? (full.length >= limit ? 'all_themes_met' : 'relaxed') : 'none';
  if (request.themes.length && full.length >= limit) pool = full;
  const key = r => `${r.ascendancy}|${r.form}|${r.damage_types[0] ?? '-'}`;
  const toScreen = screenQuota(pool, request.classes.map(c => c.ascendancy), screen, key);
  // 2. screen: bare prototypes grouped by class base. F5 (fix2 champion, open skill): 24 rows x 3 tree strategies took ~95
  // of 160 calculations and left seed jobs below their minimum, so screening is capped at SCREEN_SHARE of the budget and
  // falls back to one tree strategy when three do not fit. A single-skill request (3 calculations) is unchanged.
  const screenBudget = budget.sub(Math.max(3, Math.floor(budget.left() * SCREEN_SHARE)));
  const strategies = toScreen.length * 3 <= screenBudget.left() ? ['efficient', 'reach', 'coverage'] : ['efficient'];
  const screened = [];
  for (const asc of [...new Set(toScreen.map(r => r.ascendancy))]) {
    const screenAsc = () => {
    const screened = [];
    const rows = toScreen.filter(r => r.ascendancy === asc);
    const file = classBase(dir, rows[0].class, asc, request.level);
    const protos = rows.flatMap(row=>strategies.map(tree_strategy=>{const r={...row,tree_strategy};try { return { r, p: prototypeChanges(r, request, t, gems) }; } catch (e) { return { r, error: e.message }; }}));
    const okRows = protos.filter(x => !x.error);
    const res = batch(file, okRows.map(x => x.p.changes), screenBudget, concurrency);
    for (const x of protos) {
      if (x.error) { screened.push({ ...x.r, screen_dps: null, screen_error: x.error }); continue; }
      let r = res.get?.(x.p.changes);
      if(r&&!r.error&&screenResourceFailure(r)&&screenBudget.left()>0&&seed!=='only'){
        const attrs=unmetAttrs(r),payment=cannotPay(r)||sustainOf(r)<0;
        if(attrs.length||payment){
          const retry={...x.r,initial_attributes:attrs,initial_mana:{regen:payment,leech:payment&&x.r.form==='attack_hit'}};
          try{
            const c=prototypeChanges(retry,request,t,gems).changes;
            const fixed=batch(file,[c],screenBudget,concurrency).get?.(c);
            const ok=!!fixed&&!screenResourceFailure(fixed)&&bestDps(fixed)>0;
            x.r={...(ok?retry:x.r),screen_repair:{attrs,payment,ok,before:r.calculation_id,after:fixed?.calculation_id??null,warnings:r.engine_warnings}};
            if(ok)r=fixed;
          }catch(e){if(e.stopped)throw e;x.r.screen_repair={attrs,payment,ok:false,error:e.message};}
        }
      }
      screened.push({ ...x.r, screen_dps: r ? round(bestDps(r)) : null, screen_quality:r&&!r.error?requestScore(request,{values:{...valuesOf(r.output,r.minion_output),...components(r.output),life:r.output?.Life??null,...Object.fromEntries(['FireResist','FireResistMax','ColdResist','ColdResistMax','LightningResist','LightningResistMax'].map(k=>[k,r.output?.[k]??null]))}},{values:{}}):-Infinity,screen_error: r?.error ?? (r ? null : 'not_run_budget'), screen_failure: screenResourceFailure(r), screen_warnings: (r?.engine_warnings ?? []).filter(w => /do not meet|disabled/i.test(w)) });
    }
    return screened;
    };
    const savedScreen = journal ? journal.step('screen:' + asc, [budget.left(), 0], screenAsc) : screenAsc();
    if (savedScreen) screened.push(...savedScreen);
  }
  const bestTrees=new Map();for(const r of screened.filter(r=>r.screen_dps>0&&!r.screen_failure))if(!bestTrees.has(r.id)||(r.screen_quality??-Infinity)>(bestTrees.get(r.id).screen_quality??-Infinity))bestTrees.set(r.id,r);
  const viable = [...bestTrees.values()];
  // Final selection: diversity first, then screen DPS within the pre-engine score order.
  const ranked = viable.map(r => ({ ...r, score: (r.screen_quality??-Infinity) + Math.atan(r.score)/100 }));
  // Balanced across requested ascendancies (round robin), diversity key inside each.
  const perAsc = request.classes.map(c => B.diversify(ranked.filter(r => r.ascendancy === c.ascendancy), limit, key));
  const chosen = [];
  for (let i = 0; chosen.length < limit && perAsc.some(l => l.length > i); i++) for (const l of perAsc) if (l[i] && chosen.length < limit) chosen.push(l[i]);
  // 3. architectures. WP11 coverage: jobs in round-robin order over ascendancies; each job gets a share of what is
  // left, weighted by its kind (a scratch prototype probes ~4x more than a seed), so every chosen row is evaluated.
  // Corpus cards are read once (norms, seeds, mana candidates).
  const cards = request.corpus_hints===false&&seed==='none'?[]:seedCards() ?? (() => { try { return readCards(); } catch { return null; } })();
  // Confirmed WP7 principles as priors (read-only ledger; an inactive or missing record switches its rule off).
  const priors = (() => { try { return loadPriors(); } catch { return []; } })();
  const jobs = [];
  const starts=seed==='none'&&targetDamage(request)?diverseStarts(chosen,screened,limit,budget.left()):chosen;
  for (const row of starts) {
    const candidate = { strategy:row.tree_strategy, edges:gems.get(row.gem)?.edges, score: row.score, themes_met: row.themes_met, reasons: row.reasons };
    // F8: a skill that only works with another skill's entity (Blade Blast <- Lingering Blade) cannot be built by scratch,
    // which has one main group; its share goes to the remaining jobs (seeds may carry the author's source).
    const blocker = seed !== 'only' ? (() => { try { return B.scratchSkillBlocker(externalSourceNeeds(row.skill)); } catch { return null; } })() : null;
    if (blocker) results.push({ id: row.id, status: 'not_evaluated', reason: `scratch skipped: ${blocker.reason} (${(blocker.entities ?? []).join(', ')}; providers: ${(blocker.providers ?? []).join(', ')})` });
    else if (seed !== 'only') jobs.push({ kind: 'scratch', row, candidate, weight: JOB_WEIGHT.scratch });
    if (seed !== 'none') {
      const seeds = seedsFor(row, gems.get(row.gem), {top:3,cards: cards ?? undefined, budgetDivine: /^div/i.test(request.budget?.currency ?? '') ? request.budget.amount : null });
      if (!seeds.length) results.push({ id: row.id + '--seed', status: 'not_evaluated', reason: 'no corpus build of ' + row.ascendancy + ' similar to ' + row.skill });
      else seeds.forEach((s,i)=>{const native=nativeSeedRow(row,s,pool,request);jobs.push({kind:'seed',row:{...native,id:row.id+(i?'--source-'+(i+1):'')},candidate:{...candidate,seed_action:{screened:row.skill,selected:native.skill,reason:native===row?'screened_action':'eligible_native_action_open_request'}},seed:s,weight:JOB_WEIGHT.seed});});
    }
  }
  let weightLeft = jobs.reduce((x, j) => x + j.weight, 0);
  // Wave 3 (package I): a share of the generation budget is held for the bounded repair of rejected strong seeds
  // (design-seed-repair.mjs); jobs share the rest. request.seed_repair = { enabled:false } turns it off.
  const repairOptions = { ...SEED_REPAIR_DEFAULTS, ...(request.seed_repair ?? {}) };
  const seedRepairCalcs = jobs.some(j => j.kind === 'seed') ? Math.min(repairReserve(budgetCalcs - reserveFinal, repairOptions), Math.floor(budget.left() / 4)) : 0;
  const jobBudget = budget.sub(Math.max(0, budget.left() - seedRepairCalcs));
  // Wave 4 (L): seeds keep their no-reserve share; scratch jobs pay the reserve (reserveLedger, design-seed-repair.mjs).
  const ledger = reserveLedger(seedRepairCalcs, jobs);
  const seedJobs = new Map(jobs.filter(j => j.kind === 'seed').map(j => [j.row.id + '--seed', j]));
  // Scratch architectures: cheap evaluation of several, the rest of the budget for the best (design-budget.mjs).
  const triage = jobs.every(j => j.kind === 'scratch') ? triagePlan(jobBudget.left(), jobs.length) : null;
  if (triage) for (const j of jobs.splice(triage.evaluated)) { weightLeft -= j.weight; results.push({ id: j.row.id, status: 'not_evaluated', reason: 'calculation limit: the budget holds fewer architectures; ranked lower by the bare-skill screen' }); }
  if (triage?.deep) jobs.push({ kind: 'scratch', deep: true, weight: 0 });
  for (const [jobIndex, job] of jobs.entries()) {
    if (job.deep) {
      const best = bestTriage(results, request.preferences?.priority ?? 'balanced'), source = jobs.find(j => !j.deep && j.row.id === best?.id);
      if (!source) continue; // nothing was calculated: the rejections already say why
      Object.assign(job, { row: { ...source.row, id: source.row.id + '--full' }, candidate: { ...source.candidate, triage: { source: best.id, status: best.status, balanced: best.metrics.balanced ?? null, evaluated: triage.evaluated, each: triage.each } } });
    }
    const saved = journal?.state.steps['architecture:' + jobIndex];
    if (saved) {
      weightLeft -= job.weight;
      results.push(saved.status === 'done' ? structuredClone(saved.value) : {id:job.row.id+(job.kind==='seed'?'--seed':''),status:'not_evaluated',reason:'interrupted_architecture; reserved calculations retained'});
      continue;
    }
    const conflictSlots=job.kind==='seed'?[...readBuild(job.seed.xml).slots].filter(([slot,text])=>rareConflictDrops({slot,text}).length===2):[];
    const requiredRepair=job.kind==='seed'&&(Object.values(request.minimum_requirements??{}).some(v=>v!=null)||Object.values(request.mandatory??{}).some(v=>v===true));
    const jobMinimum=(JOB_MIN_CALCS[job.kind]??0)+(conflictSlots.length===1?2:0)+(requiredRepair?2:0);
    if (headroom() < Math.max(8, jobMinimum) + reserveFinal - finalBudget.used + seedRepairCalcs) {
      weightLeft -= job.weight;
      results.push({ id: job.row.id + (job.kind === 'seed' ? '--seed' : ''), status: 'not_evaluated', reason: 'calculation limit: not started, remaining engine headroom reserved for finished prototypes' });
      continue;
    }
    const jobStart = control.used;
    const fair = job.deep ? jobBudget.left() : triage?.deep ? triage.each : ledger.fair(job, jobBudget.left(), weightLeft);
    const share = jobBudget.sub(Math.min(jobBudget.left(), Math.max(jobMinimum, Math.min(fair, headroom() - (reserveFinal - finalBudget.used) - seedRepairCalcs - 4))), () => control.used - jobStart);
    weightLeft -= job.weight;
    const { row, candidate } = job;
    const evaluate = () => {
    if (job.kind === 'scratch') {
      const masteryReserve = masteryReserveFor(row, gems.get(row.gem), cards);
      try { return { ...evaluateArchitecture({ dir, row, request, t, gems, budget: share, concurrency, links, masteryReserve, cards, priors }), candidate, budget_share: { cap: share.max, used: share.used, metered: share.spent() } }; }
      catch (e) { if(e.stopped)throw e; return { id: row.id, status: 'error', error: e.message.slice(0, 500) }; }
    } else {
      try { return { ...evaluateSeeded({ dir, row, request, gems, budget: share, concurrency, links, seed: job.seed }), candidate, budget_share: { cap: share.max, used: share.used, metered: share.spent() } }; }
      catch (e) { if(e.stopped)throw e; return { id: row.id + '--seed', status: 'error', error: e.message.slice(0, 500), seed: job.seed.file }; }
    }
    };
    const checkedEvaluate = () => {
      const result = evaluate();
      control.boundary();
      if (result.metrics) {
        for (const failure of B.hardFilters(result.metrics,request)) if (!result.failures.some(f=>f.code===failure.code)) result.failures.push(failure);
        result.status=result.failures.length?'rejected':'passed';
      }
      return result;
    };
    results.push(journal ? journal.step('architecture:' + jobIndex, [share.max, 0], checkedEvaluate) : checkedEvaluate());
    if (!Number.isFinite(request.budget?.amount)) journal?.verified(results);
    // Monetary feasibility is unknown until finalization, so use only fully verified results here.
    if (!Number.isFinite(request.budget?.amount) && architectureProgress(progress, results.at(-1), noProgressLimit)) {
      journal?.verified(results);
      throw Object.assign(Error('no_progress_limit'), {stopped:true});
    }
    journal?.flush();
  }

  // 3a. Wave 3 (package I): bounded repair of rejected corpus seeds that are much stronger than the best prototype that
  // passed (design-seed-repair.mjs). Every move is screened by one PoB run; the chosen XML passes the same
  // finishPrototype gates, then the same novelty / pricing / delivery stages as any prototype. Calculations come from
  // the held reserve plus what the jobs left, never from the final-check reserve.
  const seedRepairs = { schema: SEED_REPAIR_SCHEMA, reserve: seedRepairCalcs, used: 0, options: { min_ratio: repairOptions.min_ratio, max_seeds: repairOptions.max_seeds, per_seed_calcs: repairOptions.per_seed_calcs }, rows: [] };
  if (repairOptions.enabled !== false && seedJobs.size) {
    const metric = ['balanced', 'boss_dps', 'ehp', 'weakest_max_hit'].includes(request.preferences?.priority) ? request.preferences.priority : 'balanced';
    const bestOf = () => results.filter(r => r.status === 'passed' && Number.isFinite(r.metrics?.[metric])).reduce((b, r) => !b || r.metrics[metric] > b.value ? { id: r.id, value: r.metrics[metric] } : b, null);
    const order = results.filter(r => r.status === 'rejected' && r.seed && r.metrics).sort((a, b) => (b.metrics[metric] ?? -Infinity) - (a.metrics[metric] ?? -Infinity));
    const repairStart = control.used;
    let tried = 0;
    for (const r of order) {
      const triage = triageSeed(r, { best: bestOf(), priority: metric, minRatio: repairOptions.min_ratio });
      const job = seedJobs.get(r.id);
      let record = { ...triage, attempted: false };
      if (triage.eligible && !job) record = { ...record, outcome: 'job_unknown' };
      else if (triage.eligible && tried >= repairOptions.max_seeds) record = { ...record, outcome: 'max_seeds' };
      else if (triage.eligible) {
        const available = Math.min(repairOptions.per_seed_calcs, budget.left(), headroom() - (reserveFinal - finalBudget.used) - 4);
        if (available < repairOptions.finish_calcs + 1) record = { ...record, outcome: 'omitted_budget', available: Math.max(0, available) };
        else {
          tried++;
          const start = control.used, share = budget.sub(available, () => control.used - start);
          const attempt = () => repairSeed({ r, job, dir, request, gems, budget: share, concurrency, links, metric, options: repairOptions, triage });
          const out = journal ? journal.step('seed-repair:' + r.id, [share.max, 0], attempt) : attempt();
          control.boundary();
          record = out.record;
          if (out.result) {
            for (const failure of B.hardFilters(out.result.metrics, request)) if (!out.result.failures.some(f => f.code === failure.code)) out.result.failures.push(failure);
            out.result.status = out.result.failures.length ? 'rejected' : 'passed';
            record = { ...record, result: { ...record.result, status: out.result.status, failures: out.result.failures.map(f => f.code) }, outcome: out.result.status === 'passed' ? 'passed' : 'rejected_by_gates' };
            out.result.seed_repair = { ...record, repaired_from: r.id };
            results.push(out.result);
          }
          journal?.flush();
        }
      }
      r.seed_repair = record;
      seedRepairs.rows.push({ prototype: r.id, eligible: record.eligible, reason: record.reason, outcome: record.outcome ?? null, targets: record.targets, blockers: record.blockers, strength: record.strength, repaired: record.result?.id ?? null, calcs: record.calcs ?? null });
    }
    seedRepairs.used = control.used - repairStart;
  }

  // 3b. WP8: structural novelty of every evaluated prototype against the quality-filtered corpus (BuildCard of the
  // prototype XML -> noveltyScore). A separate axis from performance; it joins the Pareto objectives.
  if (novelty) {
    let corpus = null;
    try { corpus = loadNoveltyCorpus().cards; } catch { corpus = null; }
    for (const r of results.filter(x => x.xml && x.metrics)) {
      journal?.boundary();
      if (headroom() - (reserveFinal - finalBudget.used) < 4) { r.novelty = { omitted: 'calculation limit' }; continue; }
      try {
        const card = buildCard({ file: path.join(projectRoot, r.xml), scenario: 'sustained' });
        const s = noveltyScore(card, corpus ?? [], { top: 3 });
        r.metrics.novelty = s.novelty;
        r.novelty = { novelty: s.novelty, band: s.band, nearest: s.nearest.slice(0, 2).map(n => ({ card: n.card, distance: n.distance, main_skill: n.main_skill, ascendancy: n.ascendancy, source: n.source, differences: n.differences })) };
      } catch (e) { r.novelty = { error: e.message.slice(0, 300) }; }
    }
  }
  // 3c. WP11 items 2, 4: variant model and budget. Every evaluated prototype gets its variants (layers, supports, items,
  // gems) priced from the dated local snapshots, then a selection inside the request budget (or an explicitly unpriced
  // comparison) and the next investment tier. No network; rare items stay `estimated`.
  const budgetReq = Number.isFinite(request.budget?.amount) ? request.budget : null;
  withPriceContext(pctx => {
    for (const r of results.filter(x => x.xml && x.metrics)) {
      const saved = journal?.state.steps['final:' + r.id];
      if (saved?.status === 'done') {
        Object.assign(r,structuredClone(saved.value));
        const xmlFile=r.xml?path.resolve(projectRoot,r.xml):null,stateFile=r.export_verification?.state_file?path.resolve(projectRoot,r.export_verification.state_file):null;
        const state=stateFile&&fs.existsSync(stateFile)?readJson(stateFile):null;
        const bound=state&&xmlFile&&fs.existsSync(xmlFile)&&state.xml===fs.readFileSync(xmlFile,'utf8');
        const ledger=bound?quoteKit(kitManifest(xmlFile,{requiredWeaponSets:request.acquisition?.required_weapon_sets??[]}),localPrices,{request,craft:false,budgetChaos:request.budget?.currency==='chaos'?request.budget.amount:null}):null;
        r.delivery_gate=deliveryGate({state:bound?state:null,ledger,request,failures:r.failures});r.certified=r.delivery_gate.certified;
        if(ledger)r.budget={...r.budget,complete_kit:ledger};
        if(!r.delivery_gate.eligible){r.status='rejected';r.failures.push({code:'cached_delivery_not_verified'});}
        continue;
      }

      if (saved) { r.status='rejected'; r.failures.push({code:'interrupted_final_verification',detail:'Reserved calculations retained; final XML not verified'}); continue; }
      const finalize = () => {
      try {
        const build = readBuild(path.join(projectRoot, r.xml));
        const variants = prototypeVariants({ id: r.id, layers: r.layers, build, supports: r.supports, cluster: r.cluster_parts, isSupport: x => /^Support/.test(x.skill_id ?? '') })
          .map(v => priceVariant(budgetReq && v.taken && !v.id.includes(':support:') ? {...v,required:true} : v, pctx));
        const rareSlots = variants.filter(v => v.required && v.components.some(c => c.kind === 'rare' && c.rarity === 'rare')).map(v => v.label);
        const order = trimOrder(priors, rareSlots, r.prior_context ?? { leech: false });
        const selection = selectInBudget(variants, { budget: budgetReq, ctx: pctx, archetype: `${r.blueprint.damage_chain.source.skill} / ${r.blueprint.ascendancy}`, order });
        r.variants = variants;
        r.budget = { ...priceSummary(selection), selection, platform: pctx?.platform ?? null, price_db: !!pctx };
        if (budgetReq && !localPrices) {
          if (!localPrices && (!selection.budget_applied || selection.over_budget_base || variants.some(v=>v.required&&v.price.cost_class==='unknown') || !selection.fits_high_estimate)) {
            r.status='rejected'; r.failures.push({code:'budget_not_verified',detail:'Budget conversion, required cost, unknown prices or high estimate prevents a verified affordable build'});
            r.budget.final_verification={status:'not_verified',xml_unchanged:true};
          } else if (finalBudget.left()<4) {
            r.status='rejected';r.failures.push({code:'budget_final_calculation_missing',detail:'No reserved calculations left for the combined selected kit'});
          } else {
            const chosen=new Set(selection.chosen.map(v=>v.id));
            const remove=variants.filter(v=>v.taken&&!v.required&&!chosen.has(v.id));
            const main=build.groups[build.main_socket_group-1];
            const names=new Set(remove.map(v=>v.label.replace(/^support /,'')));
            const removeGems=main.gems.filter(g=>names.has(g.name)).map(g=>g.index);
            const changes=removeGems.length?{skills:{groups:[{group:build.main_socket_group,remove_gems:removeGems}]}}:{};
            const finalXml=path.join(dir,'prototypes',r.id+'-budget.xml');
            let whole=runPob({input:fs.readFileSync(path.join(projectRoot,r.xml)),scenario:'sustained',changes,saveXml:finalXml});
            const authorItems=r.metrics?.author_unparsed_item_modifiers??(r.seed?true:false);
            const exported=verifyStateExport({state:calculatedState({xml:fs.readFileSync(finalXml,'utf8'),run:whole,scenario:'sustained',authorItems}),expectedRun:whole,scenario:'sustained'});
            whole=exported.run; atomicJson(finalXml+'.state.json',exported.state);
            r.export_verification={valid:exported.valid,key:exported.state.key,differences:exported.differences,state_file:path.relative(projectRoot,finalXml+'.state.json')};
            const boss=analyzeEncounter({file:finalXml,spec:{enemy:'map_boss',tier:request.map_tier,mods:[]},concurrency});
            const rare=analyzeEncounter({file:finalXml,spec:{enemy:'rare',tier:request.map_tier,mods:[]},concurrency});
            finalBudget.take(4);
            const edited=readBuild(finalXml),gem=gems.get(r.blueprint.damage_chain.source.gem_id);
            r.metrics=summarise(whole,boss,rare,gem,edited.groups,{authorItems});
            r.failures=B.hardFilters(r.metrics,request);
            if(!exported.valid)r.failures.push({code:'export_not_verified',detail:JSON.stringify(exported.differences)});
            const mech=validatePrototype({...specFromInspect(inspectBuild(fs.readFileSync(finalXml)),whole),...(treeSpecFields(fs.readFileSync(finalXml,'utf8'))??{})});
            for(const check of mech.checks.filter(c=>c.status==='fail'))r.failures.push({code:'mechanic_'+check.id,detail:check.evidence??''});
            r.mechanics={valid:mech.valid,counts:mech.counts,flagged:mech.checks.filter(c=>['fail','warn'].includes(c.status))};
            r.status=r.failures.length?'rejected':'passed';r.xml=path.relative(projectRoot,finalXml);r.calculation_id=whole.calculation_id;
            r.encounters={boss:boss.calculation_id,rare:rare.calculation_id};
            r.supports.chosen=r.supports.chosen.filter(n=>!names.has(n));
            r.blueprint.damage_chain.delivery_supports=r.supports.chosen;
            r.budget.final_verification={status:'calculated',calculation_id:whole.calculation_id,removed_supports:[...names],engine_warnings:whole.engine_warnings,applied_supports:whole.applied_supports,unparsed_item_modifiers:whole.unparsed_item_modifiers};
            selection.metrics_scope='One final PoB calculation of the complete selected XML; encounters recomputed';
          }
        }
      } catch (e) { if(e.stopped)throw e; r.budget = { error: e.message.slice(0, 300) }; if(budgetReq){r.status='rejected';r.failures.push({code:'budget_final_error',detail:e.message.slice(0,300)});} }
      if(r.blueprint&&r.xml){
    bindFinalMetadata(r);
    if(request.local_plans && localPrices){
      const packages=finalizeKits({xml:path.resolve(projectRoot,r.xml),plans:planData,quotes:localPrices,request,out:path.join(dir,'packages',r.id),budgetChaos:budgetReq&&/^chaos$/i.test(budgetReq.currency)?budgetReq.amount:null});
      r.packages=packages;
      if(packages.selected!=null){
        const chosen=packages.alternatives.find(x=>x.index===packages.selected);
        r.xml=chosen.xml;r.metrics=chosen.metrics;r.calculation_id=chosen.calculation_id;
        r.export_verification={valid:true,key:chosen.state_key,state_file:chosen.state_file,differences:[]};
        r.failures=chosen.failures;r.status='passed';r.encounters=chosen.encounters;bindFinalMetadata(r);
      }else r.failures.push({code:'local_packages_unconfirmed',detail:packages.status});
    }
    const ledger=quoteKit(kitManifest(path.resolve(projectRoot,r.xml),{requiredWeaponSets:request.acquisition?.required_weapon_sets??[]}),localPrices,{request,craft:false,budgetChaos:budgetReq&&/^chaos$/i.test(budgetReq.currency)?budgetReq.amount:null});
    r.budget={...r.budget,complete_kit:ledger};
    const statePath=r.export_verification?.state_file;
    const savedDeliveryState=statePath&&fs.existsSync(path.resolve(projectRoot,statePath))?readJson(path.resolve(projectRoot,statePath)):null;
    const deliveryState=savedDeliveryState?.xml===fs.readFileSync(path.resolve(projectRoot,r.xml),'utf8')?savedDeliveryState:null;
    r.delivery_gate=deliveryGate({state:deliveryState,ledger,request,failures:r.failures});
    r.certified=r.delivery_gate.certified;
    if(!r.delivery_gate.eligible)r.failures.push({code:'delivery_gate_unconfirmed',detail:JSON.stringify(r.delivery_gate)});
    if(budgetReq&&ledger.status!=='within_budget'){r.status='rejected';r.failures.push({code:'complete_budget_unconfirmed',detail:ledger.status});}
  }
      control.boundary();
      for (const failure of B.hardFilters(r.metrics,request)) if (!r.failures.some(f=>f.code===failure.code)) r.failures.push(failure);
      if(r.failures.length){r.certified=false;if(r.delivery_gate)r.delivery_gate={...r.delivery_gate,eligible:false,certified:false,within_budget:false};}
      r.status=r.failures.length?'rejected':'passed';
      return r;
      };
      if (journal) journal.step('final:' + r.id, [0, Math.min(4,finalBudget.left())], finalize); else finalize();
      journal?.verified(results.filter(x => journal.state.steps['final:' + x.id]?.status === 'done'));
      if (budgetReq && architectureProgress(progress, r, noProgressLimit)) {
        journal?.verified(results.filter(x => journal.state.steps['final:' + x.id]?.status === 'done'));
        throw Object.assign(Error('no_progress_limit'), {stopped:true});
      }
      journal?.flush();
    }
  }, { platform: request.platform ?? undefined, league:request.league??undefined });

  // 4. front over passing prototypes
  const passed = results.filter(r => r.status === 'passed').map(r => ({ id: r.id, ...r.metrics }));
  const objectives = novelty ? [...B.DEFAULT_OBJECTIVES, { key: 'novelty', dir: 'max' }] : B.DEFAULT_OBJECTIVES;
  const front = B.paretoFront(passed, objectives);
  const priority=request.preferences?.priority??'balanced';
  if(priority)front.front.sort((a,b)=>{const value=r=>{if(priority!=='cost')return r[priority]??null;const ledger=results.find(x=>x.id===r.id)?.budget?.complete_kit;return ['priced','within_budget'].includes(ledger?.status)?ledger.exact_chaos?.high??null:null;};const x=value(a),y=value(b);return x==null?y==null?0:1:y==null?-1:(priority==='cost'?1:-1)*(x-y);});
  // Wave 4 (O, SYSTEM-ROADMAP P2): within request.price_tie_break.threshold (default 10% of the priority metric and
  // of EHP) of the strongest passing prototype, the one with more confirmed price positions in its complete-kit ledger
  // leads the front. Only passing prototypes take part (gates are never traded); the cost is reported.
  const priceTie=priceTieBreakReport(results,front,request);
  // 5. lab: rejected prototypes become failure records
  const labRecords = [];
  if (lab) for (const r of results.filter(x => x.status === 'rejected')) {
    try {
      const rec = createRecord({ type: 'failure', title: `Design prototype rejected: ${r.blueprint.damage_chain.source.skill} ${r.blueprint.ascendancy}`.slice(0, 200),
        statement: r.failures.map(f => `${f.code}: ${f.detail}`).join('\n').slice(0, 4000),
        mechanism: 'WP5 generator hard filter on a PoB prototype (generic rare kit, greedy tree); a rejection of this implementation, not proof the architecture cannot work.',
        tags: ['design', 'wp5', ...r.failures.map(f => f.code)], scope: { skills: [r.blueprint.damage_chain.source.skill], ascendancies: [r.blueprint.ascendancy], archetypes: [r.blueprint.damage_chain.form] },
        evidence: [{ kind: 'calculation', ref: r.calculation_id, summary: `design run ${runId}: ${r.failures.map(f => f.code).join(', ')}` }],
        data: { run: runId, prototype: r.id, xml: r.xml, metrics: { dps: r.metrics.dps, boss_dps: r.metrics.boss_dps, ehp: r.metrics.ehp, mana_sustain: r.metrics.mana_sustain } } });
      labRecords.push(rec.id);
    } catch (e) { labRecords.push(`error: ${e.message.slice(0, 200)}`); }
  }

  const report = {
    game: 'poe1', patch: '3.30', status:'done', learning_model: modelProvenance(), analysis: 'design_generate', run: runId, dir: path.relative(projectRoot, dir), request,
    stages: { candidates: cand.rows.length, theme_filter: themeFilter, screened: screened.length, viable: viable.length, architectures: results.length, passed: passed.length },
    excluded_skills: cand.excluded,
    screen: screened.map(r => ({ strategy:r.tree_strategy, repair:r.screen_repair, failure:r.screen_failure??null, id: r.id, skill: r.skill, ascendancy: r.ascendancy, form: r.form, damage: r.damage_types, score: r.score, themes_met: r.themes_met.map(x => `${x.theme}:${x.by}`), screen_dps: r.screen_dps, exploration_score:r.screen_quality, exploration_dps_scope:'generic preference proxy; encounter constraints unknown', error: r.screen_error ?? undefined, warnings: r.screen_warnings?.length ? r.screen_warnings : undefined })),
    prototypes: results.map(r => r.status === 'passed' || r.status === 'rejected' ? {
      id: r.id, status: r.status, failures: r.failures, direction:{strategy:r.candidate?.strategy, edges:r.candidate?.edges,target:targetDamage(request),progress:goalProgress(r.metrics,request.minimum_requirements)}, seed_repair:r.seed_repair??undefined, architecture_repair:r.architecture_repair,seed_action:r.candidate?.seed_action,item_repair:r.item_repair,item_legality:r.item_legality,rare_replacement:r.rare_replacement,inactive_item_sets:r.inactive_item_sets??null,final_support_evidence:r.final_support_evidence??null,joint_search:r.joint_search,curse_repair:r.curse_repair,skill: r.blueprint.damage_chain.source.skill, main_variant_of: r.main_variant_of ?? undefined, ascendancy: r.blueprint.ascendancy, form: r.blueprint.damage_chain.form, damage: r.blueprint.damage_chain.damage_types,
      origin: r.seed ? 'corpus_seed' : 'scratch', novelty: r.novelty ?? null, seed: r.seed ? { file: r.seed.file, main_skill: r.seed.main_skill, score: r.seed.score, reasons: r.seed.reasons, source: r.seed.source } : undefined,
      foundation: r.foundation?.error ? r.foundation : r.foundation ? { status: r.foundation.status, counts: r.foundation.counts, warnings: r.foundation.warnings?.map(w => `${w.code}: ${w.detail}`),
        layer_decisions: r.foundation.layer_decisions?.map(d => `${d.code} (${d.detail}): ${d.decision}`) } : null,
      supports: r.supports.chosen, auras: r.blueprint.resources.reservation, utility_groups: r.blueprint.resources.utility ?? [], layers: r.layers ?? [], flags: prototypeFlags(r.metrics), conditions: r.conditions?.length ? r.conditions : undefined, config_reset: r.config_reset ? { reset: r.config_reset.reset, kept: r.config_reset.kept } : undefined, budget_share: r.budget_share, budget: r.budget, ascendancy_nodes: r.tree.ascendancy, repairs: r.repairs, mechanics: r.mechanics, export_verification:r.export_verification, delivery_gate:r.delivery_gate,certified:r.certified===true, packages:r.packages,xml: r.xml,
      metrics: { ...Object.fromEntries(componentKeys.map(k=>[k,r.metrics[k]??null])),target_config:r.metrics.target_config, target_conditions:r.metrics.target_conditions, balanced: r.metrics.balanced ?? balancedScore(r.metrics.boss_dps, r.metrics.ehp),
        boss_dps: r.metrics.boss_dps, rare_dps: r.metrics.rare_dps, dps_scope: r.metrics.dps_scope, boss_ttk_s: r.metrics.boss_ttk_s ?? r.metrics.boss_ttk_range_s, weakest_max_hit: r.metrics.weakest_max_hit, weakest_type: r.metrics.weakest_type, ehp: r.metrics.ehp, hits_to_die_rare: r.metrics.hits_to_die_rare,
        life: r.metrics.life, energy_shield:r.metrics.energy_shield,max_hit:r.metrics.max_hit,hits_to_die_boss:r.metrics.hits_to_die_boss,dps_basis:r.metrics.dps_basis,mana_cost:r.metrics.mana_cost,mana_unreserved:r.metrics.mana_unreserved,mana_payable_pool:r.metrics.mana_payable_pool,resource_use_rate:r.metrics.resource_use_rate,mana_sustain_continuous:r.metrics.mana_sustain_continuous,life_cost_sustain:r.metrics.life_cost_sustain,es_cost_sustain:r.metrics.es_cost_sustain, resists: r.metrics.resists, mana_sustain: r.metrics.mana_sustain, buttons: r.metrics.buttons, clear_score: r.metrics.clear_score, explosions: r.metrics.explosions.map(explosionText) } } : r),
    coverage: request.classes.map(c => ({ ascendancy: c.ascendancy, screened: screened.filter(r => r.ascendancy === c.ascendancy).length, viable: viable.filter(r => r.ascendancy === c.ascendancy).length,
      evaluated: results.filter(r => r.metrics && r.blueprint?.ascendancy === c.ascendancy).length, not_evaluated: results.filter(r => !r.metrics && r.id.includes('--' + slug(c.ascendancy))).length })),
    front: front.front.map(r => r.id), dominated: front.dominated, objectives, price_tie_break: priceTie, lab_failures: labRecords, seed_repairs: seedRepairs,
    priors: priors.map(p => ({ id: p.id, kind: p.kind, status: p.status, active: p.active, node: p.node ?? p.slot ?? null })),
    termination: terminationReason(results,control.used,budgetCalcs),
    pricing: { budget: budgetReq, mode: budgetReq ? 'budget' : 'unpriced_comparison', note: budgetReq ? 'Selection by gain per chaos inside the request budget; exact and estimated costs kept apart; unknown prices listed, never free.' : 'Request without budget: variants compared by gain only, prices attached for information (explicitly unpriced).' },
    calculations: { used: control.used, observations:control.observations, budget: budgetCalcs, final_budget_checks: finalBudget.used, accounting:'reserved PoB evaluations including cache lookups, auxiliary calls and explicit variants; batch reservations retained on interruption', legacy_stage_used:budget.used+finalBudget.used }, timing_s: round((Date.now() - started) / 1000),
    disclaimer
  };
  // Optional S6 stage on the best front prototypes (front order), each with its own limit outside the search budget.
  if (robustness) {
    const ids = front.front.map(r => r.id).slice(0, robustness.maxPrototypes);
    report.robustness = ids.length ? ids.map(id => ({ prototype: id, ...robustnessBrief(path.resolve(projectRoot, results.find(x => x.id === id).xml), request, path.join(dir, 'robustness', id), robustness, checkpoint?.stopFile ?? null) }))
      : { status: 'omitted', reason: 'no_passing_prototype' };
  }
  atomicJson(path.join(dir, 'candidates.json'), { rows: cand.rows.slice(0, 200), excluded: cand.excluded, screened });
  for (const r of results) if (r.blueprint) atomicJson(path.join(dir, 'blueprints', `${r.id}.json`), { blueprint: r.blueprint, metrics: r.metrics, supports: r.supports, utility: r.utility, tree: r.tree, kit_notes: r.kit_notes, failures: r.failures, variants: r.variants });
  atomicJson(path.join(dir, 'report.json'), report);
  fs.writeFileSync(path.join(dir, 'report.md'), markdown(report), 'utf8');
  control.boundary();
  return report;
  });
  } catch (error) {
    if (!error.stopped) throw error;
    const verified = [];
    const prototypeDir = path.join(dir, 'prototypes');
    for (const name of fs.existsSync(prototypeDir) ? fs.readdirSync(prototypeDir).filter(n=>n.endsWith('.xml.state.json')) : []) {
      const stateFile=path.join(prototypeDir,name), state=readJson(stateFile), xmlFile=stateFile.slice(0,-11);
      if(state.validation?.valid!==true || state.checks.export?.status!=='pass' || !fs.existsSync(xmlFile) || fs.readFileSync(xmlFile,'utf8')!==state.xml) continue;
      verified.push({xml:path.relative(projectRoot,xmlFile),state_file:path.relative(projectRoot,stateFile),key:state.key,calculation_id:state.calculation_id,status:'verified_export',budget_status:'unconfirmed'});
    }
    journal?.flush();
    const evaluated=results.filter(r=>r.metrics||r.status==='not_evaluated'||r.status==='error').map(r=>({id:r.id,status:r.status,reason:r.reason??r.error??null,failures:r.failures??[],metrics:r.metrics??null,xml:r.xml??null,budget_share:r.budget_share??null,joint_search:r.joint_search??null}));
    const passedPartial=evaluated.filter(r=>r.status==='passed'&&r.metrics).map(r=>({id:r.id,...r.metrics}));
    const frontPartial=passedPartial.length?B.paretoFront(passedPartial,B.DEFAULT_OBJECTIVES).front.map(r=>r.id):[];
    const report={analysis:'design_generate',status:'partial',reason:error.message,run:runId,screen:[],request,prototypes:evaluated.length?evaluated:verified,verified_exports:verified,front_partial:frontPartial,certified:false,budget_status:'unconfirmed',best_verified:journal?.state.best_verified??[],front:[],omitted:['unfinished architecture','remaining search','final monetary selection'],calculations:{used:control.used,budget:budgetCalcs},...(robustness?{robustness:{status:'omitted',reason:'generation_stopped: '+error.message}}:{}),timing_s:round((Date.now()-started)/1000)};
    atomicJson(path.join(dir,'report.json'),report);
    const fmt=v=>v==null?'-':Math.round(v).toLocaleString('en-US');
    fs.writeFileSync(path.join(dir,'report.md'),'# Partial generation\n\nStopped: '+error.message+' ('+control.used+'/'+budgetCalcs+' calculations). Monetary budget, robustness and final checks were not run; numbers are conditional PoB calculations.\n\nVerified exports: '+verified.length+'. Front over passed prototypes (partial): '+(frontPartial.join(', ')||'none')+'\n\n| Prototype | Status | Boss DPS | EHP | Weakest max hit | Mana /s | Failures or reason |\n|---|---|---:|---:|---:|---:|---|\n'+evaluated.map(r=>`| ${r.id} | ${r.status} | ${fmt(r.metrics?.boss_dps)} | ${fmt(r.metrics?.ehp)} | ${fmt(r.metrics?.weakest_max_hit)} | ${r.metrics?.mana_sustain??'-'} | ${(r.failures.map(f=>f.code).join(', ')||r.reason||'').slice(0,120)} |`).join('\n')+'\n','utf8');
    return report;
  }
}

export function layerMarkdown(r) {
  const lines = [];
  if (r.coverage) lines.push('', '## Coverage', '', ...r.coverage.map(c => '- ' + c.ascendancy + ': screened ' + c.screened + ', with damage ' + c.viable + ', evaluated ' + c.evaluated + ', not evaluated ' + c.not_evaluated));
  const g = x => x ? ' (' + (x.total >= 0 ? '+' : '') + x.total + '% vs alternative: DPS ' + x.dps_pct + '%, EHP ' + x.ehp_pct + '%' + (x.ms_pct != null ? ', MS ' + x.ms_pct + '%' : '') + ')' : '';
  const withLayers = r.prototypes.filter(x => x.layers?.length);
  if (withLayers.length) lines.push('', '## Layer decisions', '');
  for (const p of withLayers) {
    lines.push('- **' + p.id + '**');
    for (const l of p.layers) lines.push('  - ' + l.layer + ': ' + (l.taken ? 'taken' : 'not taken') + g(l.gain_vs_alternative) + '; alternative: ' + l.alternative + '; ' + l.reason);
    for (const fl of p.flags ?? []) lines.push('  - flag: ' + fl);
    for (const st of (p.repairs ?? []).filter(x => x.step === 'mana')) lines.push('  - mana repair, ' + st.class + ': ' + st.change + ' (' + st.sustain_before + ' -> ' + st.sustain_after + '/s)');
  }
  return lines;
}
// WP11 items 2, 4: per prototype - budget used (exact vs estimated apart), unknown-price components, next tier.
export function budgetMarkdown(r) {
  const withB = (r.prototypes ?? []).filter(p => p.budget);
  if (!withB.length) return [];
  const c = v => v == null ? '-' : `${Math.round(v).toLocaleString('en-US')}c`;
  const lines = ['', '## Budget', '', r.pricing?.note ?? ''];
  if (r.priors?.length) lines.push('', `Priors (lab, read-only): ${r.priors.map(p => `${p.id} ${p.node ?? ''} ${p.active ? 'active' : `off (${p.status})`}`).join('; ')}`);
  for (const p of withB) {
    const b = p.budget, s = b.selection;
    if (b.error) { lines.push(`- **${p.id}**: pricing failed: ${b.error}`); continue; }
    const est = b.estimated_range ? `${c(b.estimated_chaos)} (range ${c(b.estimated_range[0])}-${c(b.estimated_range[1])})` : '-';
    const head = s.mode === 'budget' ? `budget ${s.budget.amount} ${s.budget.currency} = ${c(s.budget.chaos)}${s.budget.conversion ? ' (inconsistent_currency_conversion: lower rate)' : ''}; used exact ${c(b.exact_chaos)}, estimated ${est}; left ${c(s.left_chaos)}${s.over_budget_base ? '; **base kit alone exceeds the budget**' : ''}`
      : `${s.mode}: base exact ${c(b.exact_chaos)}, estimated ${est}`;
    lines.push(`- **${p.id}**: ${head}`);
    if (s.chosen?.length) lines.push(`  - chosen: ${s.chosen.map(x => `${x.label}${x.gain_total != null ? ` +${x.gain_total}%` : ''}${x.chaos ? ` ${c(x.chaos)}` : ''}`).join('; ')}`);
    if (s.not_in_budget?.length) lines.push(`  - outside the budget: ${s.not_in_budget.map(x => `${x.label} ${c(x.chaos)}`).join('; ')}`);
    if (b.unknown?.length) lines.push(`  - unknown price (not counted, not free): ${b.unknown.join('; ')}`);
    if (b.next_tier) lines.push(`  - next tier: ${b.next_tier.reason ?? `+${(b.next_tier.adds ?? []).map(x => x.label).join(', ')}`} at ${c(b.next_tier.budget_chaos)}${b.next_tier.budget_divine != null ? ` (~${b.next_tier.budget_divine} div)` : ''}${b.next_tier.trim_order ? `; trim order ${b.next_tier.trim_order.order.join(' > ')}` : ''}`);
  }
  return lines;
}
export function markdown(r) {
  const n = v => v == null ? '-' : Math.round(v).toLocaleString('en-US');
  const lines = [`# Design run ${r.run}`, '', `Request: ${r.request.classes.map(c => c.ascendancy).join(', ')}; themes: ${r.request.themes.join(', ') || '-'}; level ${r.request.level}; T${r.request.map_tier}; buttons max ${r.request.buttons?.max ?? '-'}`, '',
    `Stages: ${r.stages.candidates} candidates -> ${r.stages.screened} screened -> ${r.stages.viable} with damage -> ${r.stages.architectures} prototypes -> ${r.stages.passed} passed. Calculations ${r.calculations.used}/${r.calculations.budget}, ${r.timing_s} s.`, '',
    '| Prototype | Origin | Status | Boss DPS | Rare DPS | Weakest max hit | EHP | Buttons | Clear | Mana/s | Basics | Novelty | Front |', '|---|---|---|---:|---:|---:|---:|---:|---:|---:|---|---|:---:|'];
  for (const p of r.prototypes) {
    if (!p.metrics) { lines.push(`| ${p.id} | | ${p.status} | ${p.error ?? p.reason ?? ''} ||||||||||`); continue; }
    const m = p.metrics;
    const basics = p.foundation?.counts ? `${p.foundation.status} (${p.foundation.counts.fail}f/${p.foundation.counts.warn}w)` : '-';
    lines.push(`| ${p.skill} / ${p.ascendancy} | ${p.origin === 'corpus_seed' ? `seed ${p.seed.file}` : 'scratch'} | ${p.status}${p.failures?.length ? ` (${p.failures.map(f => f.code).join(', ')})` : ''} | ${n(m.boss_dps)} | ${n(m.rare_dps)} | ${n(m.weakest_max_hit)} ${m.weakest_type ?? ''} | ${n(m.ehp)} | ${m.buttons} | ${m.clear_score} | ${m.mana_sustain ?? '-'} | ${basics} | ${p.novelty?.novelty != null ? `${p.novelty.novelty} ${p.novelty.band}` : '-'} | ${r.front.includes(p.id) ? 'yes' : ''} |`);
  }
  lines.push('', '## Prototypes');
  for (const p of r.prototypes.filter(x => x.metrics)) lines.push(`- **${p.skill} / ${p.ascendancy}** (${p.form}, ${p.damage.join('/')}): supports ${p.supports.join(', ') || '-'}; auras ${p.auras.join(', ') || '-'}${p.utility_groups?.length ? '; utility ' + p.utility_groups.join(', ') : ''}; ascendancy ${p.ascendancy_nodes.join(', ')}; explosions ${p.metrics.explosions.join('; ') || '-'}; \`${p.xml}\``);
  for (const p of r.prototypes.filter(x => x.foundation?.warnings?.length)) lines.push(`  - basics of ${p.id}: ${p.foundation.warnings.join('; ')}`);
  for (const p of r.prototypes.filter(x => x.foundation?.layer_decisions?.length)) lines.push(`  - basics of ${p.id} decided by calculation: ${p.foundation.layer_decisions.join('; ')}`);
  for (const p of r.prototypes.filter(x => x.conditions?.length)) lines.push(`  - **condition** on ${p.id}: ${p.conditions.map(c => `${c.code}: ${c.detail}`).join('; ')}`);
  lines.push(...layerMarkdown(r));
  lines.push(...budgetMarkdown(r));
  lines.push('', `Lab failures:${r.lab_failures.join(', ') || '-'}`, '', r.disclaimer);
  return lines.join('\n') + '\n';
}

// ---------- reference check ----------
// Derive a request from a reference example's class/ascendancy and main skill *structure* (form and damage themes,
// never the skill name), run candidates + screen, and report where the reference main skill lands.
export function verifyExample({ id, limit = 6, screen = 24, budgetCalcs = 200, concurrency = defaultConcurrency, out = null, prototype = false }) {
  const db = referenceDb(undefined, { readOnly: true });
  let ex;
  try { ex = exampleQuery('get', id, db).results[0]; } finally { db.close(); }
  if (!ex) throw new Error(`Example ${id} not found`);
  if (ex.kind === 'quarantined') throw new Error('Quarantined examples cannot be used');
  const a = ex.audit;
  const group = a.skills[(a.main_socket_group ?? 1) - 1];
  const gems = loadGems();
  const main = group.gems.map(x => gems.get(x.skill_id)).find(g => g && !g.is_support);
  if (!main) throw new Error('Reference main group has no active gem known to the knowledge DB');
  // Structure only: delivery/form themes plus the primary damage type (a full damage-type set would identify the skill).
  const structural = ['minion', 'totem', 'trap', 'mine', 'brand', 'damage_over_time', 'projectile', 'melee', 'channelling'];
  const primary = (B.damageTypesOf(main)[0] ?? '').toLowerCase();
  const themes = B.skillThemes(main).filter(x => structural.includes(x) || x === primary);
  const request = B.validateRequest({ schema: B.REQUEST_SCHEMA, source: `example:${id}`, classes: [{ ascendancy: a.ascendancy }], themes, avoid_themes: [], level: Math.min(95, a.level ?? 92), map_tier: 16,
    buttons: { max: null, text: null }, constraints: {}, budget: null, platform: null, content: [], goals: [], assumptions: ['synthetic request derived from the reference class and main-skill structure; skill name withheld'] });
  const cand = candidates(request);
  const inTheme = cand.rows.filter(r => !r.themes_missing.length);
  const rankOf = list => { const i = list.findIndex(r => r.gem === main.id); return i < 0 ? null : i + 1; };
  const check = { reference: { skill: main.name, gem: main.id, ascendancy: a.ascendancy, kind: ex.kind }, request, candidates: cand.rows.length, theme_matching: inTheme.length,
    rank_all: rankOf(cand.rows), rank_theme: rankOf(inTheme) };
  if (prototype) {
    const rep = generate({ request, limit, screen, budgetCalcs, concurrency, out, lab: false, seed: 'none', novelty: false }); // a corpus seed could leak the reference build
    const screened = rep.screen.sort((x, y) => (y.screen_dps ?? 0) - (x.screen_dps ?? 0));
    check.generate = { run: rep.run, dir: rep.dir, screened: screened.length, reference_screened: screened.some(r => r.id.startsWith(`${slug(main.id)}--`)),
      reference_screen_rank: (() => { const i = screened.findIndex(r => r.id.startsWith(`${slug(main.id)}--`)); return i < 0 ? null : i + 1; })(),
      reference_prototyped: rep.prototypes.some(p => p.id?.startsWith(`${slug(main.id)}--`)), prototypes: rep.prototypes.map(p => p.id), front: rep.front };
  }
  check.reproduced = check.generate ? check.generate.reference_prototyped : check.rank_theme != null && check.rank_theme <= screen;
  check.note = 'Reproduced = the reference main skill reaches the prototype stage (with --prototype) or the screening pool; the generator never sees the skill name.';
  return check;
}

// ---------- CLI ----------
// A corpus build is never the answer (user decision 2026-12-12): seeds join a workflow only when named explicitly.
export const workflowSeed = options => options['generation-seed'] ?? 'none';
export function deliverWorkflowResult({ result, request, out, deliverFn = deliver } = {}) {
  if (!result?.prototype) return { status: 'omitted', reason: 'no_prototype' };
  const dir = path.resolve(out);
  const xml = path.resolve(dir, result.prototype);
  const deliveryOut = path.join(dir, 'delivery');
  try {
    const packaged = deliverFn({
      xml,
      out: deliveryOut,
      request,
      progression: !!request?.progression?.enabled,
      progressionPlan: request?.progression?.mode === 'plan',
      progressionStages: request?.progression?.stages ?? null,
      log: () => {}
    });
    const failed = Object.values(packaged.steps ?? {}).some(step => step?.status === 'error');
    return { status: failed ? 'partial' : 'ready', files: packaged.files, steps: packaged.steps, guide: packaged.files?.guide ?? null };
  } catch (e) {
    return { status: 'error', error: { name: e.name, message: String(e.message).slice(0, 300) } };
  }
}
export function designCommand(rest) {
  const [op = 'help', ...args] = rest;
  if(op==='workflow'){const {options}=flags(args,['request','out','generation-calcs','refinement-calcs','generation-limit','generation-screen','generation-seed'],['deliver']);if(!options.request||!options.out)throw Error('design workflow requires --request and --out');const request=B.validateRequest(readJson(path.resolve(options.request)));B.assertSupportedCriteria(request);const result=workflow({request,out:options.out,generationCalcs:Number(options['generation-calcs']??600),refinementCalcs:Number(options['refinement-calcs']??24),localPrices:request.local_prices?importLocalQuotes(request.local_prices):null,generationLimit:Number(options['generation-limit']??3),generationScreen:Number(options['generation-screen']??6),generationSeed:workflowSeed(options),run:generate});if(options.deliver){result.delivery=deliverWorkflowResult({result,request,out:options.out});atomicJson(path.join(path.resolve(options.out),'report.json'),result);}return {status:result.status,selected:result.selected,prototype:result.prototype,certified:result.certified,stages:result.stages,delivery:result.delivery??{status:'omitted',reason:'not_requested'},report:path.join(options.out,'report.json'),guide:result.prototype?path.join(options.out,'guide-RU.md'):null};}
  if (op === 'job') return jobCommand(args, (stage, job, out) => stage === 'candidates' ? (() => { if(job.request.local_base_xml)return {total:1,top:[{source:'local_base_xml'}],excluded:[]};const c=candidates(job.request); return {total:c.rows.length,top:c.rows.slice(0,job.limits.screen),excluded:c.excluded}; })() : (() => {
    const report=generate({request:job.request,budgetCalcs:job.limits.budget_calcs,limit:job.limits.limit,screen:job.limits.screen,out,lab:false,checkpoint:{stopped:()=>fs.existsSync(path.join(out,'..','stop')),stopFile:path.join(out,'..','stop'),wallTimeMs:job.limits.wall_time_ms??null}});
    for(const row of report.prototypes??[])if(row.xml){
      if(!row.export_verification?.valid)continue;
      const state=readJson(path.resolve(projectRoot,row.export_verification.state_file));
      if(state.xml!==fs.readFileSync(path.resolve(projectRoot,row.xml),'utf8')||state.key!==row.export_verification.key)throw Error('Durable state differs from verified export');
      atomicJson(path.join(out,'states',row.id+'.json'),state);
    }
    return report;
  })());
  if (op === 'optimize') return optimizeCommand(rest);
  if (op === 'search') return searchCommand(rest,loadGems());
  if (op === 'reverse') return reverseCommand(rest);
  const { positional, options } = flags(args, ['profile', 'request', 'ascendancy', 'themes', 'limit', 'screen', 'budget-calcs', 'level', 'map-tier', 'out', 'concurrency', 'example', 'gems', 'links', 'seed','local-prices','skill','require-node','budget','priority'], ['no-lab', 'prototype', 'no-novelty','no-joint-search','no-transfigured']);
  const int = (v, d, name) => { if (v == null) return d; const x = Number(v); if (!Number.isInteger(x) || x < 1) throw new Error(`--${name} must be a positive integer`); return x; };
  if (op === 'help') return { usage: designHelp };
  if (op === 'request' || op === 'generate' || op === 'candidates') {
    let request;
    if (options.request) request = B.validateRequest(readJson(path.resolve(options.request)));
    else {
      // The system is not tied to one build: the request comes from an explicit profile or request file.
      // Plan revision 5: the main skill alone is a request; class, nodes, budget and priority are optional.
      if (!options.profile && !options.skill) throw new Error(`design ${op} needs --skill "<active skill gem>", --profile <build.json | build id> or --request <req.json>`);
      const prof = options.profile;
      const file = prof ? path.resolve(prof) : null;
      const build = !prof ? {} : fs.existsSync(file) ? readJson(file) : loadBuild(prof);
      request = B.requestFromProfile(build, { level: options.level ? int(options.level, null, 'level') : null, mapTier: options['map-tier'] ? int(options['map-tier'], null, 'map-tier') : null });
    }
    if(options['no-joint-search'])request.joint_search=false;
    if (options.ascendancy) request.classes = options.ascendancy.split(',').map(a => ({ ascendancy: a.trim() }));
    if (options.skill) request.skill = options.skill;
    if (options['no-transfigured']) request.transfigured = false;
    if (options['require-node']) request.required_nodes = options['require-node'].split(',').map(s => s.trim()).filter(Boolean);
    if (options.budget) request.budget = parseBudget(options.budget);
    if (options.priority) request.preferences = { ...(request.preferences ?? {}), priority: options.priority };
    if (options.themes) request.themes = options.themes.split(',').map(s => s.trim()).filter(Boolean);
    B.validateRequest(request);
    if (op === 'request') return { request, blueprint_schema: B.BLUEPRINT_SCHEMA, success_criteria: B.successCriteria(request) };
    if (op === 'candidates') {
      const c = candidates(request);
      const limit = int(options.limit, 30, 'limit');
      return { request, total: c.rows.length, top: c.rows.slice(0, limit).map(r => ({ id: r.id, skill: r.skill, ascendancy: r.ascendancy, form: r.form, damage: r.damage_types, family: r.family, score: r.score, themes_met: r.themes_met, missing: r.themes_missing, reasons: r.reasons })), excluded: c.excluded };
    }
    return generate({ request, limit: int(options.limit, 6, 'limit'), screen: int(options.screen, 24, 'screen'), budgetCalcs: int(options['budget-calcs'], 1000, 'budget-calcs'),
      concurrency: int(options.concurrency, defaultConcurrency, 'concurrency'), out: options.out ?? null, lab: !options['no-lab'], links: int(options.links, 6, 'links'),
      localPrices:options['local-prices']?importLocalQuotes(options['local-prices']):null, onlyGems: options.gems ? options.gems.split(',').map(s => s.trim()) : null, seed: options.seed ?? 'none', novelty: !options['no-novelty'] });
  }
  if (op === 'verify') {
    if (!options.example) throw new Error('design verify --example <id> required');
    return verifyExample({ id: options.example, limit: int(options.limit, 6, 'limit'), screen: int(options.screen, 24, 'screen'), budgetCalcs: int(options['budget-calcs'], 200, 'budget-calcs'),
      concurrency: int(options.concurrency, defaultConcurrency, 'concurrency'), out: options.out ?? null, prototype: !!options.prototype });
  }
  if (op === 'show') {
    const dir = path.resolve(positional[0] ?? '');
    return readJson(path.join(dir, 'report.json'));
  }
  throw new Error('Use design request|candidates|generate|verify|show|help');
}

export const designHelp = {
 'design workflow --request file --out new-dir [--generation-calcs 600] [--refinement-calcs 24] [--generation-limit 1..3] [--generation-screen 1..24] [--generation-seed none|both|only] [--deliver]': 'Bounded generation, exact-state prototype handoff, optional delivery package with XML, PoB code, ledger, legality and request progression, quote requests and RU guide; unknown prices never certify delivery',
  'design job create --request file [--budget-calcs 100] [--limit 1] [--screen 4]': 'Durable request with ID, generation checkpoints and optional --wall-time-ms at work-unit boundaries',
  'design job run|resume|status|stop|retry|result <id>': 'Resume completed work; stop at next unit boundary; retry clears stop/error, interrupted units remain omitted',
  'design search <xml> [--budget-calcs 64] [--width 4] [--rounds 4] [--mode beam|greedy] [--out dir] [--max-chaos N]':'Bounded whole-build PoB beam search: connected tree routes, masteries, support/item/jewel/cluster/flask/aura moves, compatible packages, Pareto candidates and flask-off validation; max-chaos omits paid edits without a complete price ledger',
  ...optimizeHelp,
  ...reverseHelp,
  'design request --skill "<active skill gem>" [--ascendancy A,B] [--require-node "Name,Name"] [--no-transfigured] [--budget 20div] [--priority balanced|boss_dps|ehp|weakest_max_hit|cost] | [--profile <build.json> | --request req.json] [--ascendancy A,B] [--themes t1,t2] [--level N] [--map-tier N]': 'Build Request Mode: structured request from the profile (unknown = null, defaults listed in assumptions), blueprint schema id and success criteria',
  'design candidates [same request options] [--limit 30]': 'Main-skill candidates from the knowledge DB x requested ascendancies: theme/axis/ascendancy-synergy score and excluded skills with reasons (no engine)',
  'design generate --request request.json (local_base_xml, local_prices, budget chaos; optional local_plans, preferences.priority, robustness {budget_calcs, mandatory_scenarios}; local_base_xml may list 2..4 XMLs, searched with equal shares) [--budget-calcs N] [--out dir]': 'Local path: bounded search or plan bundles on one base XML (or equal shares over 2..4 bases), complete-kit ledger, quote-requests.json, optional robustness stage on the selected XML with its own limit',
  'design generate [same request options] [--no-joint-search] [--limit 6] [--screen 24] [--budget-calcs 1000] [--links 6] [--gems id,id] [--seed none|both|only (default none: corpus builds are hints, not prototypes)] [--no-novelty] [--no-lab] [--out dir]': 'Candidates -> (scratch: greedy axis tree + generic rare kit; corpus seed: tree/items/jewels/flasks/masteries of the closest corpus build of the ascendancy with only the main group replaced; --seed both by default) -> structural novelty vs the corpus as an extra Pareto axis (--no-novelty off) -> PoB screen -> PoB-probed supports/auras/curse enabler -> joint tree/item refinement (default since the S7 comparison; --no-joint-search off) -> T-tier boss/rare encounters -> hard filters -> Pareto front; Blueprints, XML and report in research/lab/designs/<run>/, rejected prototypes as lab failures',
  'design verify --example <id> [--prototype] [--limit N] [--screen N] [--budget-calcs N]': 'Generator check: synthetic request from a reference example (class + main-skill structure, name withheld); reports the rank of the reference skill and, with --prototype, whether it reaches the prototype stage',
  'design show <run-dir>': 'Stored report of a design run'
};

export function bindFinalMetadata(r) {
 const build=readBuild(path.join(projectRoot,r.xml));
 const groups=build.groups.filter(g=>g.enabled&&!g.source).map(g=>({...g,gems:g.gems.filter(x=>x.enabled)}));
 const catalog=loadGems(),roles=groupRoles(groups,catalog);
 const main=groups.find(g=>g.index===build.main_socket_group);
 const supports=(main?.gems??[]).filter(g=>[...catalog.values()].some(x=>x.name===g.name&&x.is_support)).map(g=>g.name);
 r.supports={...r.supports,chosen:supports};r.blueprint.damage_chain.delivery_supports=supports;
 r.blueprint.groups=groups.map(g=>({label:g.label,slot:g.slot,gems:g.gems.map(x=>x.name)}));
 r.blueprint.defence_layers=[{layer:'pool',detail:JSON.stringify({life:r.metrics.life,energy_shield:r.metrics.energy_shield})},{layer:'resistances',detail:JSON.stringify(r.metrics.resists)}];
 r.blueprint.uptime={buttons_planned:r.metrics.buttons,pressed:r.metrics.buttons_detail?.skills??[],recast_on_duration:r.metrics.buttons_detail?.recast_on_duration??[],auto:[],limitations:['Charge sustain and trigger uptime not independently verified']};
 r.blueprint.components={core:[r.blueprint.damage_chain.source.skill],implementation:groups.flatMap(g=>g.gems.map(x=>x.name)),replaceable:[...build.slots.keys()],scope:'Final XML inventory; core classification is a plan, not ablation'};
 r.blueprint.resources={...r.blueprint.resources,...roles,mana_cost:r.metrics.mana_cost,mana_unreserved:r.metrics.mana_unreserved,mana_sustain_per_s:r.metrics.mana_sustain};
 r.utility={...r.utility,...roles,kept_groups:groups.filter(g=>g.index!==build.main_socket_group).map(g=>g.label||g.gems[0]?.name).filter(Boolean)};
 r.blueprint.state_binding={key:r.export_verification?.key??null,calculation_id:r.calculation_id,xml:r.xml};
}

// Bounded local package generation reuses the same request, money and export gates.
// S6 stage options are validated before any search so a bad field never wastes a long run.
export function robustnessOptions(request){
 const rb=request.robustness;if(rb==null)return null;
 if(typeof rb!=='object'||!Number.isInteger(rb.budget_calcs)||rb.budget_calcs<3)throw Error('request.robustness.budget_calcs must be an integer >= 3');
 if(rb.max_prototypes!=null&&(!Number.isInteger(rb.max_prototypes)||rb.max_prototypes<1||rb.max_prototypes>6))throw Error('request.robustness.max_prototypes must be 1..6');
 return {budgetCalcs:rb.budget_calcs,maxPrototypes:rb.max_prototypes??1,...(rb.mandatory_scenarios?{mandatoryScenarios:rb.mandatory_scenarios}:{})};
}
function robustnessBrief(xml,request,out,options,stopFile){
 const r=robustnessReport({xml,request,out,budgetCalcs:options.budgetCalcs,...(options.mandatoryScenarios?{mandatoryScenarios:options.mandatoryScenarios}:{}),stopFile});
 return {status:r.status,stop_reason:r.stop_reason,overall:r.summary.overall,criteria:r.summary.criteria,stress_failed:r.summary.stress.failed,map_mods_to_avoid:r.summary.map_mods_to_avoid,missing_mandatory:r.summary.missing_mandatory,budget:r.budget,report:r.report};
}
// S4 entry: several local base XMLs (different main skills or architectures) searched with an
// identical calculation share each, then one Pareto/priority selection over all verified kits.
// Plans are bound to one base hash and are rejected here. A finished scope is reused on rerun.
// The former opt-in 'adaptive' allocation (a reserve for a second round from the leading kit) was removed in E0
// (26.11.2026): two equal-limit checks showed no gain (progress/e0-optin-inventory.md). Scopes get equal shares.
export function scopeAllocation(request,budgetCalcs,n){
 if(request.local_scope_allocation!=null&&request.local_scope_allocation!=='equal')throw Error("local_scope_allocation 'adaptive' was removed (E0: no gain shown); scopes get equal shares");
 const share=Math.floor(budgetCalcs/n);if(share<8)throw Error('budget-calcs too small: each scope needs at least 8 calculations');
 return {mode:'equal',share,reserve:0};
}
export function generateLocalScopes({request,localPrices,out,budgetCalcs,checkpoint,runScope=generateLocalPackages}){
 const bases=request.local_base_xml;
 if(!Array.isArray(bases)||bases.length<2||bases.length>4||new Set(bases).size!==bases.length||bases.some(b=>typeof b!=='string'||!fs.existsSync(path.resolve(projectRoot,b))))throw Error('local_base_xml list needs 2..4 distinct existing XML paths');
 if(request.local_plans)throw Error('local_plans are bound to one base XML; use a single local_base_xml');
 const alloc=scopeAllocation(request,budgetCalcs,bases.length),share=alloc.share;
 const dir=path.resolve(out??path.join(projectRoot,'research/lab/designs','local-scopes-'+Date.now()));fs.mkdirSync(dir,{recursive:true});
 const scopes=[],rows=[];let reason=null;
 const scopeRequest=base=>({...request,local_base_xml:base,local_scope_allocation:undefined,robustness:undefined});
 const runOne=(sub,base,budget)=>{const done=path.join(sub,'report.json');let r=fs.existsSync(done)?readJson(done):null;if(r?.status!=='done')r=runScope({request:scopeRequest(base),localPrices,out:sub,budgetCalcs:budget,checkpoint});if(r.status!=='done'&&/stop|wall/i.test(r.reason??''))reason=r.reason;return r;};
 for(const [i,base] of bases.entries()){
  if(reason){scopes.push({scope:i,base,round:1,status:'omitted',reason});continue;}
  const r=runOne(path.join(dir,'scope-'+i),base,share);
  scopes.push({scope:i,base,round:1,status:r.status,reason:r.reason??null,budget:share,used:r.calculations?.used??null,selected:r.selected,front:r.front});
  for(const row of r.packages?.alternatives??[])rows.push({...row,scope:i,round:1,local_index:row.index,index:i*1000+row.index});
 }
 const policy=request.preferences?.priority??'cost';
 const second=null;
 const ranked=rankPackages(rows.filter(r=>r.gate?.eligible),policy);
 const prototypes=rows.map(r=>({...r,id:`local-s${r.scope}${r.round===2?'-r2':''}-${r.local_index}`,status:r.eligible&&r.gate?.eligible?'passed':'rejected',certified:r.gate?.certified===true,export_verification:{valid:r.export_valid,key:r.state_key,state_file:r.state_file,differences:[]}}));
 const selected=prototypes.find(r=>r.index===ranked.selected);
 const report={analysis:'design_generate',mode:'local_scopes',status:scopes.every(s=>s.status==='done')&&second?.status!=='partial'?'done':'partial',reason,request,scopes,allocation:{...alloc,second_round:second},equal_budget_per_scope:alloc.mode==='equal'?share:null,first_round_share:share,
  prototypes,front:ranked.pareto.map(i=>prototypes.find(p=>p.index===i).id),selected:selected?.id??null,best_verified:selected?[selected]:[],selection_policy:policy,tradeoffs:tradeoffReport(rows.map(r=>({...r,index:r.index})),ranked.pareto),
  calculations:{used:scopes.filter(s=>s.status!=='omitted').every(s=>Number.isFinite(s.used))?scopes.reduce((n,s)=>n+(s.used??0),0):null,budget:budgetCalcs},omitted:request.skill?['main skill changes inside one base (the request names the skill)']:[]};
 report.certified=report.status==='done'&&selected?.gate?.certified===true;
 if(report.status==='partial')for(const p of prototypes)p.certified=false;
 const rb=robustnessOptions(request);
 if(rb)report.robustness=!selected?{status:'omitted',reason:'no_selected_xml'}:robustnessBrief(path.resolve(projectRoot,selected.xml),request,path.join(dir,'robustness'),rb,checkpoint?.stopFile??null);
 if(selected)fs.copyFileSync(path.resolve(projectRoot,selected.xml),path.join(dir,'selected.xml'));
 atomicJson(path.join(dir,'report.json'),report);return report;
}
export function generateLocalPackages({request,localPrices,out,budgetCalcs,checkpoint}){
 request=B.validateRequest(structuredClone(request));B.assertSupportedCriteria(request);
 localPrices=importLocalQuotes(localPrices??{schema:'poe-local-prices/2',league:null,platform:null,quotes:[]});marketContext({request,data:localPrices});
 robustnessOptions(request);
 if(Array.isArray(request.local_base_xml))return generateLocalScopes({request,localPrices,out,budgetCalcs,checkpoint});
 const dir=path.resolve(out??path.join(projectRoot,'research/lab/designs','local-'+Date.now()));fs.mkdirSync(dir,{recursive:true});
 if(request.budget!=null&&(request.budget.currency!=='chaos'||!Number.isFinite(request.budget.amount)))throw Error('Local generation requires a chaos budget or null');
 const progressFile=path.join(dir,'checkpoint.json');
 const previous=fs.existsSync(progressFile)?readJson(progressFile):{};
 const inputBinding=identityHash({request,localPrices,plans:typeof request.local_plans==='string'?readJson(request.local_plans):request.local_plans,base:fs.readFileSync(request.local_base_xml,'utf8')});
 if(Object.keys(previous).length&&previous.input_binding!==inputBinding)throw Error('Local checkpoint inputs changed; choose a new output directory');
 const control=calculationControl({limit:budgetCalcs,used:previous.engine_used??0,stopped:checkpoint?.stopped,stopFile:checkpoint?.stopFile,wallTimeMs:checkpoint?.wallTimeMs,save:used=>atomicJson(progressFile,{input_binding:inputBinding,engine_used:used,steps:{},best_verified:[],progress:null})});
 let result,reason=null;
 try{result=withCalculationControl(control,()=>request.local_plans?finalizeKits({xml:request.local_base_xml,plans:request.local_plans,quotes:localPrices,request,budgetChaos:request.budget?.amount??null,out:path.join(dir,'packages')}):automaticLocalSearch({request,quotes:localPrices,dir,budgetCalcs,gems:loadGems()}));}
 catch(e){if(!e.stopped)throw e;reason=e.message;const f=path.join(dir,'packages','report.json');result=fs.existsSync(f)?readJson(f):{alternatives:[],selected:null,pareto:[]};}
 const prototypes=result.alternatives.map(r=>({...r,id:'local-'+r.index,status:r.eligible&&r.gate?.eligible?'passed':'rejected',certified:r.gate?.certified===true,export_verification:{valid:r.export_valid,key:r.state_key,state_file:r.state_file,differences:[]}}));
 const selected=prototypes.find(r=>r.index===result.selected&&r.gate?.eligible);
 const report={analysis:'design_generate',status:reason?'partial':'done',reason,request,prototypes,front:result.pareto.map(i=>'local-'+i),selected:selected?.id??null,best_verified:selected?[selected]:[],packages:result,calculations:{used:control.used,budget:budgetCalcs}};
 if(reason){report.certified=false;result.certified=false;for(const p of prototypes)p.certified=false;}
 // Optional S6 stage on the selected XML only, with its own calculation limit (not taken from the search budget).
 // It never changes the selection: it reports whether the chosen kit holds on mandatory and stress scenarios.
 report.certified=report.status==='done'&&selected?.gate?.certified===true;
 if(report.status==='partial')for(const p of prototypes)p.certified=false;
 const rb=robustnessOptions(request);
 if(rb){
  if(!selected)report.robustness={status:'omitted',reason:'no_selected_xml'};
  else if(reason)report.robustness={status:'omitted',reason:'generation_stopped: '+reason};
  else report.robustness=robustnessBrief(path.resolve(projectRoot,selected.xml),request,path.join(dir,'robustness'),rb,checkpoint?.stopFile??null);
 }
 atomicJson(path.join(dir,'report.json'),report);atomicJson(progressFile,{input_binding:inputBinding,engine_used:control.used,steps:{},best_verified:report.best_verified,progress:null});return report;
}
