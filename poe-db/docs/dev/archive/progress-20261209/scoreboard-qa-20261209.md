# Artifact QA как команда CLI — 09.12.2026

QA выданных прототипов перенесён из приватного скрипта (`research/lab/request-fit-20261127/package-delivery-metered.mjs`, жёсткий лимит 60) в команду `scoreboard qa`. Коммитов нет.

## Что сделано

1. **`poe-db/scripts/scoreboard-qa.mjs`** (новый). `qaScoreboard({dir, out, only})` читает сохранённое табло. Для каждой задачи с прототипом выполняются проверки:
   - `claims` — нет ложного «numbers are a lower bound»; при author unparsed направление эффекта `unknown`;
   - `guide_ru` — гайд есть, нет NaN/undefined, есть метрики boss_dps/ehp/life/mana_sustain, applied Supports и имя сценария. Без Supports или сценария — `unknown`;
   - `notes_ascii` — PoB Notes в печатном ASCII;
   - `share_round_trip` — `exportCode`: bytes equal, 0 mismatches;
   - `import_round_trip` — `importCode`: re-save recompute без расхождений;
   - `fresh_replay` — `runPob(noCache)` против ожидаемого расчёта Final Support baseline; без ожидаемого расчёта — `unknown`;
   - `identity` — `validation.valid`, совпадение state key и main skill.

   **Support evidence** — сводка probes по статусам и список non-positive. Пометка: положительный урон не сертифицирует Support.

   **Классификация:** `no_delivery` (с причинами генерации, `request_not_delivered_not_proven_impossible`) / `ready` (QA pass + request fit pass + certified) / `conditional` (QA pass, остальное нет) / `qa_failed` / `unverified` (unknown или partial). Две последние добавлены, чтобы артефакт с непройденным QA не считался `conditional`.

   **Учёт вызовов:** 6 вызовов движка на задачу с прототипом (export 2 + import 3 + fresh 1); лимит = 6 × число таких задач в выборке, через `calculationControl`. Задача не начинает engine-проверки, если не хватает полной доли. При остановке лимитом проверки получают `not_checked`, `summary.complete=false`, `verdict=partial` — это не pass. Берётся operation lock. Пишутся `<out>/qa.json` и для каждой задачи `import-code.txt`, `imported.xml`, `verification.json`. Отчёт содержит `scoreboard_fingerprint`, `code_fingerprint` и `same_code`.
2. **`scoreboard.mjs`:**
   - операция `qa` (`--dir`, `--out`, `--tasks`), справка в `scoreboardHelp`;
   - `projectRootProblem()`: `scoreboard run` вне корня проекта отказывает с понятной ошибкой до начала работы; `scoreboard qa` выдаёт `warning`. QA сам пути от cwd не берёт;
   - неактивный счётчик бюджетной оценки. `budgetEstimate(report)` читает `report.budget.craft_estimate` (строку или `.verdict`/`.status`), запасной вариант — `report.budget.estimate`. Строка табло получает `budget_estimate`. В `summary.budget_estimate` попадают `{estimated_within_budget, estimated_over_budget, other, absent}`, но только если хотя бы одна задача это поле содержит. Критерий `budget` и request fit не изменились; тест это закрепляет.
3. `agent.mjs` не менялся: `scoreboard` уже передаётся в `scoreboardCommand`.

## Тесты

`node --check` для обоих модулей. `node --test test/scoreboard-qa.test.mjs test/scoreboard.test.mjs`: 11/11. Новые тесты используют поддельный движок со списанием вызовов и проверяют:
- полную проверку → `conditional` и `no_delivery`, 6/6 вызовов;
- лимит → partial / `unverified`;
- NaN в гайде → `qa_failed`;
- кириллицу в Notes → fail;
- отсутствие ожидаемого расчёта → `unknown`;
- чужой main skill → fail;
- отказ запуска вне корня;
- счётчик оценки отдельно от бюджетного критерия.

Полный набор тестов не запускался — его запускает мастер-сессия.

## Пробный прогон

Запуск из корня проекта:

```
node poe-db/scripts/agent.mjs scoreboard qa --dir research/lab/benchmarks/scoreboard-refinement-path-20261130 --out research/lab/request-fit-20261127/qa-cli-20261209 --tasks elem-fireball,saboteur-explosive-trap
```

- **12/12 вызовов** (лимит 6 × 2), 4.8 с; export/import брали calculation cache, fresh replay — `cache_hit=false`.
- Обе задачи: все 7 проверок pass, `conditional`. Fireball: fit pass; Saboteur: fit unknown (budget), не certified.
- Share round trip: 729/728 stats, 0 mismatches, `normalized_by_pob=true`. Число в приёмке («800 stats») относилось, вероятно, к другому сравнению; проверка та же.
- Support: 10 probes, 9 damage-positive; Charged Traps (Saboteur) — `damage_nonpositive_utility_unknown`, как и в приёмке.
- `same_code=false`: табло снято на 2d1109d, код с тех пор менялся. QA проверяет артефакты текущим движком, а не табло.
- Отказ `scoreboard run` из `poe-db/` проверен: ошибка до создания каталога.

## Открытые вопросы

- Имена полей бюджетной оценки предварительные (`report.budget.craft_estimate` → `verdict`/`status`). Их подтвердит мастер-сессия; затем — поправить `budgetEstimate` и тест.
- Доля в 6 вызовов на задачу соответствует текущим `exportCode`/`importCode`. При изменении числа их внутренних `runPob` долю нужно пересмотреть, иначе QA станет partial (безопасно, но шумно).
- Проверка метрик в гайде — точное вхождение `String(value)`. Если гайд начнёт форматировать числа (разделители, округление), проверка даст fail; тогда сравнивать нужно с форматтером гайда.
- `ready` требует `certified=true`; сейчас ни одна задача не сертифицирована, так что на практике `ready` = 0.
- Полное QA 10 задач (60 вызовов) не запускалось — по заданию нужна была только выборка.
