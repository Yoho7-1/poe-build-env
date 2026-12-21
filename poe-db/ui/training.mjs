import fs from 'node:fs';
import path from 'node:path';
import {criticalBuildWarnings} from '../scripts/learning.mjs';
import { inspectBuild } from '../scripts/pob.mjs';
import { atomicJson } from '../scripts/workspace.mjs';
import { readCards, qualityFilter } from '../scripts/corpus-learn.mjs';
import { ablationBudget, mapLimit } from '../scripts/learning-jobs.mjs';

// Uploads explicitly migrate supported older exports before this verified 3.30 pipeline.
// budget: PoB hosts split into builds in flight x lanes per build (POB_HOSTS respected); default from this computer.
export async function trainBatch({ root, files, command, update, stopped = () => false, id, budget = ablationBudget() }) {
  const dir = path.join(root, 'research/lab/ui/runs', id);
  fs.mkdirSync(dir, { recursive: true });
  const results = [], imported = [];
  const emit = (stage, text, extra = {}) => update({ stage, text, ...extra });
  const stop = () => { if (stopped()) throw Object.assign(new Error('Остановлено после завершения текущего этапа. Повторный запуск использует кэш PoB.'), { stopped: true }); };
  emit('snapshot', 'Фиксируем активную модель до добавления новых данных');
  const baseline = await command(['learning','baseline']);
  emit('validate', 'Проверяем версии и структуру загруженных билдов');
  for (const f of files) {
    stop();
    try {
      const audit = inspectBuild(fs.readFileSync(f.path));
      if (audit.tree_version !== '3_30') throw new Error(`Дерево ${audit.tree_version ?? 'unknown'}: для обучения нужен экспорт 3.30. Перенос старого патча выполняется отдельно, явно.`);
      const card = await command(['build', 'card', f.path]);
      stop();
      if (!(card.identity?.level >= 80)) throw new Error('Уровень ниже 80 или неизвестен: фильтр качества не допускает этот билд в обучение');
      if (!card.features?.ascendancy || card.features.ascendancy === 'None') throw new Error('Не задано Ascendancy: билд не проходит фильтр качества');
      const heldout = readCards(path.join(root, 'research/lab/corpus/heldout/cards'));
      if (heldout.some(c => c.signature === card.signature || c.identity?.pob_sha256 === card.identity.pob_sha256)) throw new Error('Этот билд или его структурный аналог находится в held-out. Обучение на нём нарушит разделение выборок.');
      if (card.quality?.skill_disabled_reason) throw new Error(card.quality.skill_disabled_reason);
      const critical=criticalBuildWarnings(card.quality?.engine_warnings);
      if(critical.length)throw new Error('Билд не проходит проверку требований или сокетов: '+critical.join('; '));
      const rec = { upload: f.id, name: f.name, status: 'validated', skill: card.features.main_skill, ascendancy: card.features.ascendancy, level: card.identity.level,
        warnings: [...(f.migration?[{code:'migrated_build',detail:`Автоматически перенесён ${f.migration.from.join(', ')} → 3_30; исходник и отчёт сохранены. Перенос дерева не подтверждает доступность предметов и все механики патча.`},...(f.migration.warnings??[])]:[]), ...(card.quality?.engine_warnings ?? []), ...(card.quality?.unparsed_item_modifiers ? [{ code: 'unparsed_item_modifiers', detail: `${card.quality.unparsed_item_modifiers} неразобранных модификаторов` }] : [])], card };
      results.push(rec);
      emit('validate', `Проверен ${f.name}`, { results: results.map(({ card, ...r }) => r) });
    } catch (e) { if (e.stopped) throw e; results.push({ upload: f.id, name: f.name, status: 'excluded', reason: e.message }); emit('validate', `Пропущен ${f.name}: ${e.message}`, { results: results.map(({ card, ...r }) => r) }); }
  }
  stop();
  emit('import', 'Добавляем подходящие билды в локальный корпус');
  for (const r of results.filter(r => r.status === 'validated')) {
    stop();
    try {
      const f = files.find(f => f.id === r.upload);
      const existing = readCards(path.join(root, 'research/lab/cards')).find(c => c.identity?.pob_sha256 === r.card.identity.pob_sha256);
      const existingXml = existing ? path.join(root, 'research/lab/corpus/xml', path.basename(existing.identity.file)) : null;
      const added = existingXml && fs.existsSync(existingXml) ? { xml: existingXml } : await command(['corpus', 'add', f.path, '--trust', f.discovery?'community':'unknown', '--source', f.source ?? f.name,...(f.migration?['--origin-patch',f.migration.from.find(v=>v!=='3_30').replaceAll('_','.')]:[])]);
      r.xml = added.xml; r.status = 'imported'; imported.push(r);
      emit('import', `Добавлен ${r.name}: ${r.skill}`, { results: results.map(({ card, ...r }) => r) });
    } catch (e) { r.status = 'failed'; r.reason = e.message; emit('import', `Ошибка импорта ${r.name}`, { results: results.map(({ card, ...r }) => r) }); }
  }
  const quality = qualityFilter(readCards(path.join(root, 'research/lab/cards')),{allowSimilar:true});
  const total = imported.length;
  let completed = 0;
  emit('analyze', `PoB определяет вклад компонентов по одному: билдов одновременно ${budget.builds}, потоков на билд ${budget.concurrency}`, { completed, total });
  // Several builds in flight: each ablation is its own command and writes only its own files; results stay in upload order.
  await mapLimit(imported, budget.builds, async r => {
    stop();
    const stem = path.basename(r.xml, '.xml');
    if (!quality.keep.has(stem)) { r.status = 'excluded'; r.reason = quality.excluded.find(e => e.file === stem)?.reasons.join('; ') ?? 'Не прошёл фильтр качества корпуса'; completed++; emit('analyze', `Пропущен дубликат ${r.name}`, { completed, total, results: results.map(({ card, ...r }) => r) }); return; }
    try {
      r.status = 'analyzing';
      const plan = await command(['analyze', 'ablate', r.xml, '--plan']);
      r.planned_components = plan.components?.length ?? null;
      emit('analyze', `${r.name}: ${r.planned_components ?? '?'} компонентов`, { completed, total, results: results.map(({ card, ...r }) => r) });
      stop();
      const args = ['analyze', 'ablate', r.xml, '--concurrency', String(budget.concurrency), '--out', path.join(dir, `${r.upload}.ablation.json`)];
      const selection = r.card.skills?.main_selection;
      if (selection && (selection.chosen_group??selection.chosen) !== (selection.saved_group??selection.saved)) {
        const changes = path.join(dir, `${r.upload}.changes.json`);
        atomicJson(changes, { selection: { main_socket_group: selection.chosen_group??selection.chosen } });
        args.push('--changes', changes);
      }
      const report = await command(args);
      if (!report.rows?.length || report.truncated || report.rows.some(x => x.error || x.tier === 'error')) throw new Error('Абляция неполная или содержит ошибки. Отчёт сохранён для диагностики; в обучение не включён.');
      const target = path.join(root, 'research/lab/corpus/ablation', `${stem}.json`);
      atomicJson(target, report);
      r.status = 'done'; r.components = report.rows.length; r.core = report.summary?.core?.length ?? 0;
      r.major = report.summary?.major?.length ?? 0;
      r.report = path.relative(root, target).replaceAll('\\', '/');
      r.warnings.push(...(report.baseline?.engine_warnings ?? []));
      r.findings = report.rows.filter(x => ['core','major'].includes(x.tier)).slice(0,8).map(x => ({ label: x.label, kind: x.kind, tier: x.tier, dps_loss: x.offense_loss_pct, defense_loss: x.defense_loss_pct }));
      completed++;
      emit('analyze', `Изучен ${r.name}: ${r.components} компонентов`, { completed, total, results: results.map(({ card, ...r }) => r) });
    } catch (e) { if (e.stopped) throw e; r.status = 'failed'; r.reason = e.message; completed++; emit('analyze', `Не удалось изучить ${r.name}: ${e.message}`, { completed, total, results: results.map(({ card, ...r }) => r) }); }
  }, { stopWhen: e => !!e.stopped });
  stop();
  const successful = results.filter(r => r.status === 'done');
  if (!successful.length) return { status: 'no_data', results: results.map(({ card, ...r }) => r), model: null, note: 'Ни один новый билд не прошёл полный цикл. Модель не изменена.' };
  emit('learn', 'Создаём отдельную версию кандидата; активная модель сохраняется');
  const model = await command(['learning','candidate']);
  stop();
  // Evaluation only after enough new eligible families since the last evaluation (learning trigger); otherwise the
  // candidate stays a saved version and the reason is kept in the run history.
  const trigger = await command(['learning','trigger',model.id]);
  stop();
  let evaluation;
  if (trigger.evaluate) {
    emit('validate_model', `Проверяем прогнозы на фиксированной выборке и генератор на четырёх нейтральных запросах. ${trigger.reason}`);
    evaluation = { ...(await command(['learning','evaluate',model.id])), trigger };
  } else {
    evaluation = { baseline: baseline.id, candidate: model.id, decision: 'deferred', reasons: [trigger.reason], trigger };
    emit('validate_model', trigger.reason, { evaluation });
  }
  stop();
  emit('decision', 'Решаем, можно ли принять обновление', {evaluation});
  let activation=null;
  if(evaluation.decision==='accepted') activation=await command(['learning','accept',model.id,'--expected',baseline.id]);
  const activeStatus=await command(['learning','status']);
  const activeVersion=activeStatus.versions.find(v=>v.id===activeStatus.active?.id);
  emit('summary', activation?'Новая версия принята и подключена к поиску':'Сохранена прежняя активная версия', {evaluation,active_model:activeStatus.active});
  return { status: results.some(r => r.status !== 'done') ? 'partial' : 'done', results: results.map(({ card, ...r }) => r),
    added_components: successful.reduce((n, r) => n + r.components, 0), trained_files: successful.length,
    candidate_model:model, model:activeVersion?{...activeVersion,keys:activeVersion.keys}:null, evaluation, activation,
    note: activation?'Кандидат прошёл проверки и принят. Поиск использует новую версию.':`Кандидат не активирован: ${evaluation.decision}. ${evaluation.reasons.join('; ')}` };
}
