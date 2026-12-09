# Полезность Supports без прироста урона (2026-12-09)

Пункт roadmap «Полезность Supports без прироста урона». Диагностика, ничего не выключается и не удаляется ради fit. Коммитов нет.

## Что сделано

- Новый модуль `poe-db/scripts/support-utility.mjs`: `supportUtility({withOutput,withoutOutput,sameSelection})` сравнивает вывод PoB «с Support» и «без Support» по фиксированному списку полей PoB (категории charges, speed, defence, resource, duration_area, control; также с префиксами `MainHand:`/`OffHand:`). Локальных моделей нет: только разности полей, которые PoB сам выводит.
- Классификация: `utility_measured` — есть хотя бы одна благоприятная разность (названа метрика, with/without/delta/relative); иначе `utility_unknown` с причиной `only_unfavourable_pob_deltas`, `no_pob_utility_delta`, `missing_pob_output` или `selection_or_damage_basis_changed`. Всегда `claims:{strong:'unknown',required:'unknown'}`.
- `not_modelled` всегда содержит `charge_generation_rate` и `uptime_from_generation`: PoB берёт число зарядов/стаков из конфигурации, а не из шанса генерации. Категория без единого поля PoB в выводе тоже попадает в `not_modelled`.
- `poe-db/scripts/final-support-evidence.mjs`: для probe со статусом `damage_nonpositive_utility_unknown` добавляется `probe.utility` из тех же двух расчётов (baseline и without). Дополнительных вызовов PoB нет, бюджет не меняется. Статус probe по урону не меняется.

## Файлы

- `poe-db/scripts/support-utility.mjs` (новый)
- `poe-db/scripts/final-support-evidence.mjs` (импорт + одна строка)
- `poe-db/test/support-utility.test.mjs` (новый, 2 теста)
- `poe-db/test/final-support-evidence.test.mjs` (+1 тест: utility без лишних вызовов и без заявлений о силе)
- `research/lab/plan-20261209/support-utility-forecast.json` — прогноз, записан до замеров
- `research/lab/plan-20261209/support-utility-measured.json` — замеры

## Тесты

`node --check` обоих скриптов — ок. `node --test test/support-utility.test.mjs test/final-support-evidence.test.mjs` — 5/5 pass. Полный набор не запускался.

## Замеры (6 вызовов PoB: sustained, full, noCache; baseline и remove_gems Support в main socket group)

| Билд / Support | Урон (CombinedDPS) with → without | Разности PoB | Класс |
|---|---|---|---|
| deadeye-barrage / Momentum | 1 825 491 = 1 825 491 | ManaCost 0→1, ManaPerSecondCost 0→1.45, ManaUnreserved 296→295 (и рост Life/ManaReservedMod) | `utility_unknown`: `only_unfavourable_pob_deltas` |
| jugg-ground-slam / Endurance Charge on Melee Stun | 804 679 = 804 679 | MainHand:EnemyStunThresholdMod 0.75→0.56 (благопр.), MainHand:EnemyStunDuration 0.751→0.866 (благопр.), ManaCost 22→27, ManaPerSecondCost 91.5→112.3 | `utility_measured` (контроль: оглушение) |
| saboteur-explosive-trap / Charged Traps | 29 592 → 29 236 (−1.2%) | ManaCost 52→63, ManaPerSecondCost 99.1→120.0; CritMultiplier 3.97→3.92 (поле урона, не utility) | `utility_unknown`: `only_unfavourable_pob_deltas` |

Main skill и база урона совпадают в обоих расчётах всех трёх пар. `engine_warnings`: у Saboteur только «eligible items missing an anoint: Amulet»; у остальных пусто. Заряды: в конфигурации сценария зарядов нет, `EnduranceCharges`/`PowerCharges`/`FrenzyCharges` = 0 с Support и без — поэтому per-charge эффекты (4% MORE за Endurance Charge, trap throwing speed за Frenzy, crit multi/trigger radius за Power) в этих расчётах инертны, а генерация зарядов — `not_modelled`.

## Прогноз против факта

- Momentum: прогнозировал рост attack Speed (PoB по умолчанию берёт среднее число стаков в бою). Факт: `Speed` 4.354 одинаков с Support и без. Прогноз не подтвердился; причина не исследована (возможно, порядок применения `Multiplier:MomentumStacks` относительно расчёта скорости или условие `Combat`). Movement speed без изменения — подтвердилось. Рост стоимости — подтвердилось. Польза Momentum остаётся unknown.
- Endurance Charge on Melee Stun: прогноз «только стоимость или unknown; возможна разность stun-полей». Факт: stun-поля изменились (порог оглушения врага ×0.56 вместо ×0.75, длительность +15%). Подтвердилось частично: измеренная польза — контроль, а не заряды. Генерация зарядов — not_modelled, как и ожидалось.
- Charged Traps: прогноз «только стоимость, throwing speed и радиус 0 без зарядов». Подтвердилось. Неожиданно: CritMultiplier и урон без Support немного выше (−1.2% с Support); причина не исследована.

Ни один результат не означает, что Support сильный, обязательный или бесполезный: в PoB не видна главная механика всех трёх (генерация зарядов/стаков в реальном бою).

## Запрос на подключение (для мастера)

1. `design-workflow.mjs` менять не нужно: он уже вызывает `finalSupportEvidence` и пишет `final-support-evidence.json`; поле `probes[].utility` появится там автоматически.
2. `design-generate.mjs` (строки ~850–857) ведёт собственный цикл probe без utility. Чтобы и там была польза, точная правка (без новых вызовов PoB, `final` и `r` уже `full:true`):
   - импорт: `import {supportUtility} from './support-utility.mjs';`
   - в строке `finalSupportEvidence.probes.push({...})` заменить объект на
     `const status=without.value==null||whole.value==null?'unknown':whole.value>without.value?'positive':'damage_nonpositive_utility_unknown';`
     `finalSupportEvidence.probes.push({name:support.name,status,without,calculation_id:r.calculation_id,...(status==='damage_nonpositive_utility_unknown'?{utility:supportUtility({withOutput:final.output,withoutOutput:r.output,sameSelection:JSON.stringify(final.main_skill)===JSON.stringify(r.main_skill)})}:{})});`
   Проверить, что `final` там рассчитан с `full:true` (иначе часть полей utility не попадёт в вывод и станет not_modelled/unknown).
3. Отчёты/scoreboard, если показывают probes, могут выводить `utility.status`, `utility.favourable`, `utility.reason`; это не gate.

## Открытые вопросы

- Почему Momentum не меняет `Speed` в PoB для Barrage в сценарии sustained — отдельная проверка кода PoB (CalcOffence, блок momentum stacks).
- Почему Charged Traps снижает CritMultiplier на 0.05 без зарядов.
- Измерение пользы при сконфигурированных зарядах (например, Endurance/Frenzy/Power Charges = max) — это другой сценарий, требует явного решения, а не правки gates.
