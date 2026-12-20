// design deliver (plan revision 4): packages a generated prototype (design workflow prototype.xml/selected.xml or any
// local XML): build.xml, verified PoB share code, standard map boss/rare encounters, completeness gaps, dated price
// ledger with unique price lines, 3.30 item legality and a Russian guide skeleton. Nothing in the build is changed.
import fs from 'node:fs';
import path from 'node:path';
import { projectRoot, flags, readJson, atomicJson } from './workspace.mjs';
import { encounterSummary, divineRate, budgetChaos, uniqueFloorLookup, itemTitle } from './delivery-pricing.mjs';
import { validateRequest } from './design-blueprint.mjs';
import { parseBudget } from './design-variants.mjs';
import { createRequire } from 'node:module';
const requireModule = createRequire(import.meta.url);
const round = (v, d = 0) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
const rel = f => { const r = path.relative(projectRoot, f); return r.startsWith('..') || path.isAbsolute(r) ? f : r.split(path.sep).join('/'); };
const fmt = v => v == null || !Number.isFinite(v) ? '?' : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : Math.abs(v) >= 1e4 ? (v / 1e3).toFixed(1) + 'k' : String(Math.round(v));
export const DELIVER_SCHEMA = 'poe-delivery/1';


function mainGroup(build) {
  const groups = build.groups.filter(g => g.enabled);
  return groups.find(g => g.index === build.main_socket_group) ?? groups.slice().sort((a, b) => b.gems.length - a.gems.length)[0] ?? null;
}
const itemName = text => { const lines = String(text ?? '').split(/\r?\n/).map(s => s.trim()).filter(Boolean); const i = lines.findIndex(l => /^Rarity:/i.test(l)); return i >= 0 ? [lines[i + 1], lines[i + 2]].filter(x => x && !/:/.test(x)).join(', ') : lines[0] ?? ''; };

export function deliver({ xml = null, out, request = null, mapTier = 16, code = true, craft = false, progression = false, progressionStages = null, progressionPlan = false, log = () => {} }) {
  if (!out) throw Error('design deliver needs --out <new dir>');
  const dir = path.resolve(out);
  if (fs.existsSync(dir) && fs.readdirSync(dir).length) throw Error('Output directory is not empty: ' + dir);
  fs.mkdirSync(dir, { recursive: true });
  const facts = null;
  const source = xml ? path.resolve(xml) : null;
  if (!source || !fs.existsSync(source)) throw Error('Build XML not found: ' + (source ?? '(none)'));
  const buildXml = path.join(dir, 'build.xml');
  fs.copyFileSync(source, buildXml);
  const { readBuild } = requireModule('./analysis-candidates.mjs');
  const build = readBuild(buildXml);
  const result = { schema: DELIVER_SCHEMA, created_at: new Date().toISOString(), source: { xml: rel(source) },
    build: { class: build.class, ascendancy: build.ascendancy, level: build.level }, files: { xml: rel(buildXml) }, steps: {} };

  // 1. Share code (PoB SaveDB output, engine round trip).
  if (code) {
    try { const { exportCode } = requireModule('./pob.mjs'); const c = exportCode(fs.readFileSync(buildXml)); fs.writeFileSync(path.join(dir, 'pob-code.txt'), c.code + '\n'); result.files.code = rel(path.join(dir, 'pob-code.txt')); result.steps.code = { status: 'pass', round_trip: c.round_trip.ok }; }
    catch (e) { result.steps.code = { status: 'error', error: String(e.message).slice(0, 300) }; }
    log('code: ' + result.steps.code.status);
  }
  // 2. Encounters (standard map boss / rare of the tier) and base numbers.
  try { result.steps.encounters = { status: 'pass', ...encounterSummary({ xml: buildXml }, { mapTier }) }; }
  catch (e) { result.steps.encounters = { status: 'error', error: String(e.message).slice(0, 300) }; }
  log('encounters: ' + result.steps.encounters.status);
  // 3. Completeness gaps.
  try { const { analyzeCoverage } = requireModule('./analysis-coverage.mjs'); const c = analyzeCoverage({ file: buildXml }); result.steps.coverage = { status: 'pass', summary: c.summary, findings: c.findings.map(f => ({ layer: f.layer, code: f.code, severity: f.severity, detail: f.detail, next: f.next })) }; }
  catch (e) { result.steps.coverage = { status: 'error', error: String(e.message).slice(0, 300) }; }
  // 4. Price ledger and 3.30 legality.
  try {
    const { kitManifest, quoteKit } = requireModule('./price-ledger.mjs');
    const m = kitManifest(buildXml), q = quoteKit(m, null, { request, craft: craft ? 'auto' : false });
    atomicJson(path.join(dir, 'ledger.json'), q); result.files.ledger = rel(path.join(dir, 'ledger.json'));
    const rate = divineRate(), budget = request ? budgetChaos(request) : { chaos: null };
    const rows = q.components ?? [];
    const byClass = {}; for (const r of rows) byClass[r.cost_class] = (byClass[r.cost_class] ?? 0) + 1;
    const floors = uniqueFloorLookup(), floored = [];
    try { for (const r of rows) if (r.cost_class === 'unknown' && /Rarity: UNIQUE/i.test(r.description ?? '')) { const c = floors.pick(itemTitle(r.description), r.description); if (Number.isFinite(c?.chaos)) floored.push({ id: r.id, name: itemName(r.description) + (c.variant ? ' [' + c.variant + ']' : ''), cost_class: c.class, chaos: round(c.chaos * (r.quantity ?? 1)) }); } } finally { floors.close(); }
    const flooredIds = new Set(floored.map(f => f.id)), low = (q.exact_chaos?.high ?? 0) + floored.reduce((a, f) => a + f.chaos, 0);
    result.steps.price = { status: q.status, confirmed_chaos: round(q.exact_chaos?.high), low_chaos: round(low), low_divine: rate ? round(low / rate, 1) : null, divine_chaos: rate,
      by_class: { ...byClass, ...(floored.length ? { unique_line: floored.length, unknown: (byClass.unknown ?? 0) - floored.length } : {}) }, budget_chaos: budget.chaos, over_budget_known: budget.chaos != null && low > budget.chaos,
      basis: 'confirmed = dated poe.ninja rows of the exact variant (+ craft bounds with --craft); low = confirmed + cheapest line of unconfirmed uniques (unique_floor, variant/anoint/corruption unresolved)',
      priced: rows.filter(r => r.quote && r.cost_class !== 'rule_confirmed').map(r => ({ id: r.id, name: r.kind === 'item' || r.kind === 'jewel' || r.kind === 'cluster' ? itemName(r.description) : String(r.description).split('\n')[0], cost_class: r.cost_class, chaos: round(r.quote.high) })).concat(floored).sort((a, b) => b.chaos - a.chaos),
      unknown: rows.filter(r => r.cost_class === 'unknown' && !flooredIds.has(r.id)).map(r => ({ id: r.id, name: r.kind === 'gem' ? r.description : itemName(r.description), reasons: r.reasons })) };
    const items = m.feasibility?.items ?? [];
    result.steps.legality = { status: m.feasibility?.status ?? 'unknown', items: items.filter(i => i.status !== 'pass').map(i => ({ slot: i.slot, status: i.status, reasons: (i.reasons ?? []).map(r => typeof r === 'string' ? r : r?.code ?? JSON.stringify(r)).slice(0, 4) })) };
  } catch (e) { result.steps.price = { status: 'error', error: String(e.message).slice(0, 300) }; }
  log('price: ' + result.steps.price.status);
  // Progression is an explicit delivery step. Plan mode only derives stages
  // and encounter definitions. Full mode runs the pinned PoB for every stage.
  if (progression || request?.progression?.enabled) {
    try {
      const { analyzeProgression, markdownProgression } = requireModule('./analysis-progression.mjs');
      const mode = progressionPlan || request?.progression?.mode === 'plan' ? 'plan' : 'full';
      const stageFile = progressionStages ?? request?.progression?.stages ?? null;
      const supplied = stageFile ? path.resolve(stageFile) : null;
      const pr = analyzeProgression({ file: buildXml, scenario: request?.progression?.scenario ?? 'sustained', stages: supplied ? readJson(supplied) : null, plan: mode === 'plan' });
      const json = path.join(dir, 'progression.json'), md = path.join(dir, 'progression.md');
      atomicJson(json, pr); fs.writeFileSync(md, markdownProgression(pr), 'utf8');
      result.files.progression = rel(json); result.files.progression_markdown = rel(md);
      result.steps.progression = { status: mode === 'plan' ? 'planned' : 'pass', mode, stages: pr.stages?.length ?? 0, regressions: pr.summary?.regressions ?? null, disclaimer: pr.disclaimer ?? null };
    } catch (e) { result.steps.progression = { status: 'error', error: String(e.message).slice(0, 300) }; }
  } else result.steps.progression = { status: 'omitted', reason: 'not_requested' };
  // 5. Guide skeleton (RU), generated only from the facts above.
  const main = mainGroup(build);
  result.main_skill = main ? { slot: main.slot, gems: main.gems.filter(g => g.enabled).map(g => `${g.name} ${g.level}/${g.quality}`) } : null;
  fs.writeFileSync(path.join(dir, 'guide-RU.md'), guideRu(result, facts, build), 'utf8');
  result.files.guide = rel(path.join(dir, 'guide-RU.md'));
  result.next = [
    `Адаптация под бюджет/защиту: design workflow --request <request.json с local_base_xml: "${rel(buildXml)}"> --out <new dir>`,
    `Точечные улучшения: analyze upgrades ${rel(buildXml)} --auto supports|uniques --budget <N>c; design optimize ${rel(buildXml)} --metric balanced --out <new.xml>`,
    `Риски контента: analyze report ${rel(buildXml)} --md <f.md>; design robustness --xml ${rel(buildXml)} --request <request.json>`
  ];
  atomicJson(path.join(dir, 'delivery.json'), result);
  return result;
}

export function guideRu(r, facts, build) {
  const e = r.steps.encounters ?? {}, p = r.steps.price ?? {}, l = r.steps.legality ?? {}, cov = r.steps.coverage ?? {};
  const lines = [];
  lines.push(`# ${facts?.skill ?? r.main_skill?.gems?.[0] ?? 'Build'} — ${build.ascendancy ?? build.class} (уровень ${build.level})`, '');
  lines.push('Черновик гайда собран автоматически из расчёта PoB 2.68.1 (3.30). Числа PoB — условный расчёт, не игровой тест.', '');
  if (r.source.url) lines.push(`Источник: ${r.source.url}${r.source.origin_patch && r.source.origin_patch !== '3.30' ? ` (сделан под ${r.source.origin_patch}, дерево перенесено в 3.30 PoB; тексты предметов авторские)` : ''}`, '');
  lines.push('## Импорт в PoB', '', r.files.code ? `Код: \`${r.files.code}\` → PoB: Import/Export Build → Import from code.` : 'Код не создан: импортировать `build.xml`.', '');
  lines.push('## Цифры (стандартные встречи T' + (e.map_tier ?? '?') + ')', '',
    '| Метрика | Значение |', '|---|---:|',
    `| Boss DPS (map boss) | ${fmt(e.boss_dps)} |`, `| Rare DPS | ${fmt(e.rare_dps)} |`, `| Weakest max hit | ${fmt(e.weakest_max_hit)} (${e.weakest_type ?? '?'}) |`,
    `| EHP | ${fmt(e.ehp ?? facts?.ehp)} |`, `| Life / ES | ${fmt(e.life ?? facts?.life)} / ${fmt(e.energy_shield ?? facts?.energy_shield)} |`, `| Resists F/C/L/Chaos | ${e.resists ? [e.resists.fire, e.resists.cold, e.resists.lightning, e.resists.chaos].join(' / ') : '?'} |`, `| Mana sustain /s | ${e.mana_sustain ?? '?'} |`, '');
  if (r.main_skill) lines.push('## Главный навык', '', `Слот: ${r.main_skill.slot ?? '?'}`, '', ...r.main_skill.gems.map(g => '- ' + g), '');
  lines.push('## Цена (нижняя граница)', '', `Не меньше ${fmt(p.low_chaos)} chaos ≈ ${p.low_divine ?? '?'} div (курс ${p.divine_chaos ?? '?'} chaos). Подтверждено строками poe.ninja точного варианта: ${fmt(p.confirmed_chaos)} c; unique_variant_match — строка варианта, найденного по тексту предмета; unique_floor — самая дешёвая строка (вариант не определён); anoint и corruption не учтены. Позиций без цены: ${p.unknown?.length ?? '?'} — это не ноль.`, '');
  const grouped = []; for (const x of p.priced ?? []) { const g = grouped.find(y => y.name === x.name && y.cost_class === x.cost_class); if (g) g.n++; else grouped.push({ ...x, n: 1 }); }
  for (const x of grouped.slice(0, 12)) lines.push(`- ${x.name}${x.n > 1 ? ' ×' + x.n : ''}: ${fmt(x.chaos)} c${x.n > 1 ? ' каждый' : ''} (${x.cost_class})`);
  if ((p.unknown ?? []).length) lines.push('', 'Без цены (купить/скрафтить по ценам рынка): ' + p.unknown.slice(0, 12).map(u => u.name || u.id).join('; '));
  lines.push('');
  if (r.steps.progression?.status === 'pass' || r.steps.progression?.status === 'planned') {
    lines.push('## Прогрессия', '', 'Сохранена в `' + (r.files.progression ?? 'progression.json') + '` и `' + (r.files.progression_markdown ?? 'progression.md') + '`. Режим: ' + r.steps.progression.mode + '. Числа PoB остаются условным расчётом, а plan режим описывает этапы без расчёта движком.', '');
  }
  if ((l.items ?? []).length) {
    lines.push('## Предметы под замену в 3.30', '', 'Проверка легальности предметов 3.30: `fail` — так предмет не существует (заменить близким аналогом); `unknown` — не удалось доказать.', '');
    for (const i of l.items) lines.push(`- ${i.slot}: ${i.status} — ${i.reasons.join(', ')}`);
    lines.push('');
  }
  const gaps = (cov.findings ?? []).filter(f => f.severity === 'gap');
  if (gaps.length) { lines.push('## Пробелы комплекта', ''); for (const g of gaps) lines.push(`- ${g.detail}`); lines.push(''); }
  if (facts?.config?.length) lines.push('## Допущения конфигурации автора', '', facts.config.join(', '), '');
  lines.push('## Что проверить в игре', '', '- Ротация и число кнопок; работа флаконов.', '- Ресурс (мана/жизнь) при реальной частоте применения.', '- Механики, которые PoB не считает: `mechanic gaps`.', '');
  return lines.join('\n');
}

// Request of a delivery: the request file, --budget overrides its budget; --budget alone is enough to check the price.
export function deliveryRequest(options) {
  const request = options.request ? validateRequest(readJson(path.resolve(options.request))) : null;
  return options.budget ? { ...request, budget: parseBudget(options.budget) } : request;
}

export function deliverCommand(args) {
  const { options } = flags(args, ['xml', 'out', 'request', 'budget', 'map-tier', 'progression-stages'], ['no-code', 'craft', 'progression', 'progression-plan']);
  if (!options.xml) throw Error('design deliver --xml <prototype.xml> --out <new dir>');
  const request = deliveryRequest(options);
  const r = deliver({ xml: options.xml, out: options.out, request, mapTier: Number(options['map-tier'] ?? request?.map_tier ?? 16), code: !options['no-code'], craft: !!options.craft, progression: !!options.progression, progressionStages: options['progression-stages'] ?? null, progressionPlan: !!options['progression-plan'], log: m => process.stderr.write(m + '\n') });
  return { status: Object.values(r.steps).some(s => s.status === 'error') ? 'partial' : 'ready', files: r.files, build: r.build, encounters: r.steps.encounters, price: { low_chaos: r.steps.price?.low_chaos, low_divine: r.steps.price?.low_divine, confirmed_chaos: r.steps.price?.confirmed_chaos, unknown: r.steps.price?.unknown?.length, status: r.steps.price?.status },
    legality: { status: r.steps.legality?.status, items: r.steps.legality?.items?.length }, gaps: r.steps.coverage?.summary, next: r.next };
}
export const deliverHelp = {
  'design deliver --xml <prototype.xml> --out <new dir> [--budget 20div|3000c] [--request req.json] [--map-tier 16] [--no-code] [--craft] [--progression] [--progression-plan] [--progression-stages stages.json]':
    'Handoff package of a generated prototype (or any local XML): build.xml, verified PoB share code, standard map boss/rare encounters, optional campaign/maps progression report, coverage gaps, dated price ledger (lower bound; --craft adds craft upper bounds, slow), 3.30 item legality, guide-RU.md skeleton; nothing in the build is changed'
};
