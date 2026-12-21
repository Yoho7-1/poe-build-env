# Волна 2b, пакет E — `strength_warnings` на табло, 09.12.2026

Информационный сигнал: выданный прототип сильно слабее лучшего seed задачи и/или той же задачи на прошлом табло. Gates, вердикты, request fit, certified, QA verdict/classification и denominator не меняются. Табло не запускалось, commit не делался.

## Что сделано

- Новый `poe-db/scripts/scoreboard-strength.mjs` (чистые функции, без движка):
  - метрики `boss_dps`, `ehp`, `weakest_max_hit`; warning, если `delivered < ratio x reference`;
  - порог `--strength-ratio` (по умолчанию 0.25, то есть в 4 раза слабее), допустим только (0, 1); причина печатается в `reason`;
  - эталон `seed`: лучшее значение по каждой метрике среди `origin: corpus_seed` из `tasks/<id>/generation/report.json`, любой статус; в предупреждении есть id, статус и коды отказа seed;
  - эталон `baseline`: та же задача на табло `--baseline <dir>`; в выводе есть `baseline_same_task_set`;
  - `--seed-scope fallback|all` (по умолчанию `fallback`): сравнение с seed даёт warning, только если выдан не seed (fallback генератора). Выданный прототип определяется по `report.coverage.replay.state_file`. Если выдан сам seed, а другой seed (отклонённый) сильнее, это `seed_notes`, а не warning: выбор между seeds — работа gates. `all` превращает такие сравнения в warnings;
  - unknown: нечисловая метрика у выданного прототипа или эталона, задача без seeds (`no_seed_candidates`), задачи нет на baseline (`baseline_task_missing`), источник прототипа неизвестен (`delivered_origin_unknown`, с `would_warn`). Всё это `unknown`, а не warning и не ноль. Без доставки — `not_applicable`.
- `scoreboard.mjs`: `withStrength` пишет полный `sb.strength_warnings` и краткий `summary.strength_warnings` после `summarizeScoreboard` (её вывод не меняется). Изменения:
  - `run`/`rescore`/`show` принимают `--baseline`, `--strength-ratio`, `--seed-scope`;
  - `show` пересчитывает предупреждения только для чтения, без записи;
  - если опции не заданы, `rescore` и `show` берут их из сохранённого запуска;
  - в compact-строках есть `strength`;
  - help обновлён (`scoreboardHelp` живёт в этом файле, проводка в `agent.mjs` не нужна).
- `scoreboard-qa.mjs`: `qaScoreboard({ strength: { baseline, ratio, scope } })` и CLI `qa --baseline …`. Работа QA:
  - `rows[].strength` считается после `finish()`;
  - `summary.strength_warnings` — отдельный счётчик с `informational: true`; verdict, classification и qa его не читают;
  - неверный порог отклоняется до блокировки и вызовов движка;
  - ошибка чтения baseline записывается в `strength.error` и не ломает QA.

## Тесты

`node --check` для трёх скриптов. Запуск `node --test test/scoreboard-strength.test.mjs test/scoreboard-qa.test.mjs test/scoreboard.test.mjs` из `poe-db`: 18/18 pass. Новые тесты:
- `scoreboard-strength.test.mjs`, 5 тестов: эталон seed, разделители путей, fallback против seed, unknown и порог, неизменность gates;
- 1 тест в `scoreboard-qa.test.mjs`: warning не меняет qa, classification и verdict, неверный порог отклоняется.

Полный `node --test` не запускался — это делает координатор.

## Офлайн-проверка (без прогона табло)

`scoreboard show research/lab/benchmarks/scoreboard-wave2-20261209 --baseline research/lab/benchmarks/scoreboard-item-legality-1-20261130` (только чтение):

| Режим | Задач с warning | Предупреждения |
|---|---|---|
| default (`fallback`, 0.25, baseline) | **2**: deadeye, slayer | deadeye `seed:boss_dps` 31 443 < 8 107 994 (`barrage--deadeye--seed`, rejected), `baseline:boss_dps` 31 443 < 2 196 398; slayer `seed:ehp` 15 387 < 84 645 (rejected), `baseline:boss_dps` 150 569 < 44 153 738, `baseline:ehp` 15 387 < 84 645 |
| без baseline | 2: deadeye, slayer (только seed) | slayer `seed:boss_dps` нет: у всех seeds `boss_dps` null (`no_damage`) → unknown, перекрыт warning по EHP |
| `--seed-scope all` | 6: + jugg, elem, necro, saboteur | выдан seed, но отклонённый seed сильнее (mana/ES cost не держится, CI life recovery, requirements unmet) |
| обратно (30.11 против 09.12) | 0 | 6 seed_notes |

`seed_notes` 6 в default: jugg (2), elem (2), necro (1), saboteur (1). Gates в выводе: valid 10, fit 9 pass / 1 unknown, certified 0, как в приёмке волны 2.

## Прогноз против факта

Прогноз: private `research/lab/wave2b-20261209/strength-forecast.json`. Записан до кода. До него я видел метрики seeds только у slayer, deadeye и jugg.

| Пункт | Прогноз | Факт | Совпал |
|---|---|---|---|
| задач с warning | 3 (3–6) | 2 (default) / 6 (`all`) | точка нет, см. ниже |
| slayer: baseline boss_dps, baseline ehp, seed ehp, seed boss_dps unknown | да | да | да |
| deadeye: seed boss_dps, baseline boss_dps; ehp без warning | да | да | да |
| jugg: seed boss_dps (отклонённый seed) | warning | seed_note (default) / warning (`all`) | изменён дизайн |
| baseline warnings | 2 задачи | 2 | да |
| прочие 7: 0–3 seed warning от отклонённых seeds | — | 3 (elem, necro, saboteur) в `all` | в диапазоне |

**Отклонение от прогноза.** Дизайн изменён после первого замера, и это видно. В первой версии сравнение шло с любым seed, и warnings получили 6/10 задач. 4 из них — шум: выдан seed, прошедший gates, а сильнее него seeds, отклонённые по требованиям запроса. Поэтому добавлен `--seed-scope` с умолчанием `fallback`. Оно оставляет ровно случаи волны 2, где генератор потерял все seeds и выдал fallback. Режим `all` сохраняет прежнее поведение.

## Запросы на проводку

Нет: help и разбор опций находятся в `scoreboard.mjs`, `agent.mjs` не менялся.

## Открытые вопросы координатору

1. Порог 0.25 и метрики `boss_dps/ehp/weakest_max_hit` — начальный выбор. На волне 2 оба настоящих случая выше порога в 70–290 раз. Порог 0.5 добавил бы шум baseline (deadeye EHP 0.42).
2. `seed_notes` (выдан seed, но отклонённый seed сильнее в 5–64 раза) могут быть полезны для аудита отказов seeds (например, jugg `mana_not_sustained` при 7.1M). Сейчас они только считаются.
3. Метрики отклонённых seeds — условный расчёт PoB по сборке, не прошедшей gates. Это ориентир, а не достижимая сила.
