// Bounded exact-main diagnostics. Never chooses another main group or repairs supports.
import fs from 'node:fs';
import path from 'node:path';
import { runPob, inspectBuild, pobConfigVars } from './pob.mjs';
import { readBuild, pobGems } from './analysis-candidates.mjs';
import { isSupportGem } from './analysis-ablation.mjs';
import { conservativeProviderConfig, withoutCustomModifierBlocks } from './provider-contract.mjs';
import { effectiveDps, resourceModel, resourceAssessment, sha256, canonicalJson } from './analysis-core.mjs';
import { damageProfile, defenseProfile, resourceProfile } from './build-card.mjs';

export function supportRelevance(before, after) {
  const a = effectiveDps(before).value, b = effectiveDps(after).value;
  const loss = Number.isFinite(a) && Number.isFinite(b) && a > 0 ? (a-b)/a*100 : null;
  return { loss_percent: loss, status: loss == null ? 'unknown' : loss > 0.01 ? 'measured_damage_contribution' : 'utility_condition_or_unmodelled_review',
    note: 'Single removal in this scenario; not additive, not a ranking of alternatives or proof of uselessness.' };
}

export function replayEvidence(file, directory, { probeSupports = true } = {}) {
  if(fs.existsSync(directory)) throw new Error('Use a new evidence directory; historical evidence must not be overwritten');
  fs.mkdirSync(directory, { recursive: true });
  const raw = fs.readFileSync(file, 'utf8'), build = readBuild(file), inspected = inspectBuild(raw);
  const defaults = runPob({input:raw,scenario:'sustained',full:true});
  const config = conservativeProviderConfig({...defaults.config,...inspected.config}, pobConfigVars());
  const changes = { config, replace_items: [...build.slots].filter(([s])=>/^Flask /.test(s)).map(([slot,text])=>({slot,text,active:false})) };
  const exact = path.join(directory,'exact.xml');
  const normalized = runPob({input:withoutCustomModifierBlocks(raw),scenario:'sustained',changes,saveXml:exact,full:true,noCache:true});
  // The persisted intervention is itself recalculated without ephemeral changes.
  const replay = runPob({input:fs.readFileSync(exact,'utf8'),scenario:'sustained',full:true,noCache:true});
  const same = canonicalJson(normalized.output) === canonicalJson(replay.output);
  const b = readBuild(exact), main = b.groups.find(g=>g.index===b.main_socket_group);
  const resources = resourceModel(replay.output);
  const action = { selected_main: replay.main_skill?.name ?? null, group:b.main_socket_group,
    paid_event_rate: resources.use_rate, costs: Object.fromEntries(['mana','life','es'].map(k=>[k,resources[k].payment])),
    upstream:'unknown', utility:'not_modelled', upkeep:'unknown', providers:'intrinsic engine effects conditional; external toggles removed',
    recovery: Object.fromEntries(['mana','life','es'].map(k=>[k,resources[k].recovery])) };
  const probes=[];
  if(probeSupports && !main?.source) for(const gem of main?.gems ?? []) {
    if(!gem.enabled || !isSupportGem(pobGems())(gem)) continue;
    const r=runPob({input:fs.readFileSync(exact,'utf8'),scenario:'sustained',changes:{skills:{groups:[{group:main.index,remove_gems:[gem.index]}]}},full:true});
    fs.writeFileSync(path.join(directory,`support-${gem.index}.json`),JSON.stringify(r,null,2));
    probes.push({name:gem.name,gem:gem.index,calculation_id:r.calculation_id,...supportRelevance(replay.output,r.output)});
  }
  const damage=replay.main_skill?.minion ? {effective_dps:null,scope:'omitted',dps_basis:null,reason:'Minion support marginal scope requires a separate contract'} : {...damageProfile(replay.output),scope:'player'};
  const card={identity:{file:path.basename(exact),pob_sha256:sha256(fs.readFileSync(exact)),level:replay.level,calculation_id:replay.calculation_id},
    features:{main_skill:replay.main_skill?.name ?? null},tree:{points:replay.allocated_points},damage,defense:defenseProfile(replay.output),resources:resourceProfile(replay.output),
    comparison_contract:{patch:replay.patch,engine:replay.engine,scenario_hash:sha256(canonicalJson(replay.config)),
      provider_contract_hash:sha256('conservative-external-off-intrinsic-conditional-v1'),gem_policy:'exact_saved_gems_no_equal_policy_claim',
      action_scope:'selected_main_continuous_stress',replay_verified:same,budget_verified:false},
    action,assessment:resourceAssessment(resources,{action}),supports:probes,
    evidence:{source_sha256:sha256(raw),exact_xml_sha256:sha256(fs.readFileSync(exact)),engine:replay.engine,
      engine_warnings:replay.engine_warnings??[],unparsed_item_modifiers:replay.unparsed_item_modifiers??null,
      unparsed_custom_mods:replay.unparsed_custom_mods??null,applied_supports:replay.applied_supports??null,
      config:replay.config,scenario:replay.scenario_definition},
    caveats:['Exact gem levels and support choices differ across adaptations; inspect pair before strength claims.','Provider uptime, upstream and utility resources unknown.','No acquisition, equal-budget or gameplay certification.']};
  for(const [name,value] of Object.entries({normalized,replay,card})) fs.writeFileSync(path.join(directory,`${name}.json`),JSON.stringify(value,null,2));
  fs.writeFileSync(path.join(directory,'GUIDE-RU.md'),`# ${card.features.main_skill ?? 'Unknown main'}: условный replay\n\n`+
    `PoB ${replay.engine?.version??'unknown'}, patch ${replay.patch??'unknown'}. Exact XML: [exact.xml](exact.xml); evidence: [card.json](card.json); полный расчёт: [replay.json](replay.json). Совпадение fresh output: ${same}.\n\n`+
    `Effective DPS: ${damage.effective_dps??'unknown'} (${damage.dps_basis??'omitted'}). EHP: ${card.defense.ehp??'unknown'}. Continuous Mana/s: ${card.resources.mana_sustain_per_second??'unknown'}. Это stress выбранного действия; upkeep, utility/upstream и gameplay sustain неизвестны. Цены и доступность unknown.\n\n`+
    `Supports: ${probes.map(p=>`${p.name}: ${p.loss_percent==null?'unknown':p.loss_percent.toFixed(2)+'%'} marginal DPS`).join('; ')||'omitted'}. Удаления не складываются. Нулевой вклад требует проверки utility/conditions; пять сильных Supports не подтверждаются одним applied count.\n\n`+
    `Warnings: ${(replay.engine_warnings??[]).join('; ')||'none'}. Unparsed item modifiers: ${replay.unparsed_item_modifiers?.length??'unknown'}. Проверить нераспознанные строки, requirements и uptime intrinsic providers перед рекомендацией. Flasks и внешние condition/buff toggles выключены. Campaign/progression не рассчитаны.\n`);
  return card;
}
