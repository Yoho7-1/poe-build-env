import {components} from './design-objectives.mjs';
import * as B from './design-blueprint.mjs';
import {metrics as coreMetrics,resourceModel} from './analysis-core.mjs';
import {damageOf} from './analysis-encounter.mjs';
const round=(v,d=0)=>v==null||!Number.isFinite(v)?null:Math.round(v*10**d)/10**d;
export const explosionText = e => `${e.source || 'unknown'} ${Number.isFinite(e.chance) ? Math.round(e.chance * 100) + '%' : 'unknown'} x ${Number.isFinite(e.pct_life) ? e.pct_life + '%' : 'unknown'} life ${e.type || 'unknown'}`;
function bestDps(r){return r&&!r.error?damageOf(r.output??{},null,r.minion_output).best_dps??0:0;}
import {kitUnparsed,splitUnparsed} from './design-state.mjs';
export {kitUnparsed,splitUnparsed};
// authorItems: see splitUnparsed (false = every line is ours; true = all author; array = the seed's own lines, delta).
// Plan revision 5: the default priority "balanced" = geometric mean of boss DPS and EHP (both must be known).
export const balancedScore = (dps, ehp) => Number.isFinite(dps) && Number.isFinite(ehp) && dps > 0 && ehp > 0 ? Math.round(Math.sqrt(dps * ehp)) : null;
// These are declared inputs, not evidence that the effect can be kept up.
export function targetConditions(run) {
  const config=run.config??{};
  const active=Object.entries(config).filter(([k,v])=>v!==false&&v!=null&&v!==0&&v!==''&&
    /stage|charge|onkill|recently|shock|scorch|ash|exposure|curse|wither|^buff/i.test(k));
  return {scenario:run.scenario??null,declared:Object.fromEntries(active),
    custom_modifiers:!!String(config.customMods??'').trim()||!!run.unparsed_custom_mods?.length,
    utility_cycle:'not_modelled',flask_uptime:'unknown',gameplay_sustain:'unknown'};
}
export function summarise(final, boss, rare, gem, groups, { authorItems = false } = {}) {
  const o = final.output ?? {};
  const unparsed = splitUnparsed(final.unparsed_item_modifiers, authorItems);
  const warnings = final.engine_warnings ?? [];
  const minion = !!final.main_skill?.minion || (!(bestDps({ output: o }) > 0) && !!final.minion_output);
  const buttons = B.countButtons(groups);
  const res = ['FireResist', 'ColdResist', 'LightningResist'].map(k => o[k] ?? null);
  return {
    target_conditions:targetConditions(final), ...components(o), target_config:{enemyIsBoss:final.config?.enemyIsBoss??null,presetBossSkills:final.config?.presetBossSkills??null},
    dps: round(bestDps(final)), boss_dps: round(boss?.damage?.best_dps), rare_dps: round(rare?.damage?.best_dps), dps_scope: boss?.damage?.scope ?? null, dps_basis: boss?.damage?.dps_basis ?? null,
    boss_ttk_s: boss?.damage?.time_to_kill_s ?? null, boss_ttk_range_s: boss?.damage?.time_to_kill_range_s ?? null,
    weakest_max_hit: rare ? Math.min(...Object.values(rare.defence.max_hit).filter(v => v != null)) : null, weakest_type: rare?.defence?.weakest_type ?? null,
    max_hit: rare?.defence?.max_hit ?? null, ehp: Number.isFinite(o.TotalEHP)?o.TotalEHP:null, balanced: balancedScore(boss?.damage?.best_dps, o.TotalEHP), hits_to_die_rare: rare?.defence?.hits_to_die ?? null, hits_to_die_boss: boss?.defence?.hits_to_die ?? null,
    life: o.Life ?? null, energy_shield: o.EnergyShield ?? null, life_unreserved: o.LifeUnreserved ?? null,
    resists: { fire: res[0], cold: res[1], lightning: res[2], chaos: o.ChaosResist ?? null }, resists_capped: Math.min(...res.map(v => v ?? -100)),
    mana_cost: o.ManaCost ?? null, mana_unreserved: o.ManaUnreserved ?? null, mana_payable_pool: o.ManaCostPayablePool ?? null, mana_sustain: round(coreMetrics.mana_sustain.read(o), 1),
    mana_sustain_continuous: round(resourceModel(o)?.mana.net_continuous, 1), life_cost_sustain: round(coreMetrics.life_cost_sustain.read(o), 1), es_cost_sustain:o.ESPerSecondCost>0?round(resourceModel(o)?.es.net_continuous,1):null,resource_use_rate: resourceModel(o)?.use_rate ?? null,
    explosions: (final.explode_mods ?? []).map(e => ({ source: e.source_name, chance: e.chance, pct_life: e.amount, type: e.type, conditions: e.conditions })),
    clear_score: B.clearScore([...gem.types, ...gem.minion_types], (final.explode_mods ?? []).length),
    buttons: buttons.pressed, buttons_detail: buttons, minion,
    unmet_requirements: warnings.filter(w => /do not meet|too many gems|not enough sockets/i.test(w)), skill_disabled: final.skill_disabled_reason ?? null,
    // Flask activation triggers ("Used when Charges reach full", the kit's automatic flasks) carry no stat: PoB leaves
    // them unparsed and models them through the slot's active flag, so they are not unparsed kit modifiers.
    // Author lines stay visible; their unmodelled effects can help or harm, so the numeric direction is unknown.
    unparsed_item_mods: unparsed.ours.length, author_unparsed_item_mods: unparsed.author.length,
    author_unparsed_item_modifiers: unparsed.author.map(u => ({ slot: u.slot ?? null, line: u.line ?? null })), engine_warnings: warnings,
    budget: final.budget ?? null
  };
}
