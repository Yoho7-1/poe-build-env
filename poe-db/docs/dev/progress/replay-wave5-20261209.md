# Пакет R (волна 5, фаза A): replay табло, smoke-пресет, P4

Статус: **в работе** (код в заморозке — черновики вне `poe-db/scripts`).

## Прогноз (до замера)

`research/lab/wave5-20261209/R-forecast.json` (private): на 3b — 7 replay, xml 7/7, market 95, rule 98, craft 19 [17; 24], unknown 87 [82; 89] (M: 89; N/O могли только добавить craft), budget_confirmed 0, quality_certified 0 [0; 2]; время последовательно ~55 мин, `--jobs 7` ~18 мин, без крафта ~30 с.

## Сделано

- Черновики (до разморозки, вне fingerprint): `research/lab/wave5-20261209/R/draft/scoreboard-replay.mjs`, `scoreboard-certify.mjs`.
- `replayScoreboard({from,out,only,craft,jobs,baseline})`: по каждой выданной задаче — `kitManifest`+`quoteKit` (как `design-workflow.mjs` после волны 4), `quoteRequests`→`marketReferences`→`craftPricedRequests`, `craftBudgetReport`/`craftEstimateCounts`; легальность `inspectFeasibility` против `prototype-state.json` (`checks.items.structural` = только не-pass предметы); offline QA (claims, guide_ru, notes_ascii; share/import/fresh replay/identity → `omitted: requires_pob`); strength по сохранённым метрикам (generation читается из исходного табло); P4-счётчики. Пишет `<out>/scoreboard.json` (формат табло + блок `replay`, fingerprint — исходного прогона, `replay.code_fingerprint` — текущий) и `<out>/replay-diff.json` (по задачам и сводке). Параллельно `--jobs N` (дочерние процессы `node`, по умолчанию половина ядер).
- P4 (`scoreboard-certify.mjs`): `quality_certified` (valid replay + request_fit pass + robustness pass + нет strength warning), `budget_confirmed` (все позиции ledger подтверждённого класса), `certified` (оба), причины-блокеры; `rare_or_tree` → `rare` и `tree`; `price_tie_break` (`applied`, `strength_cost`) из `report.price_tie_break`. Старое поле `summary.certified` (сертификация workflow) не меняется; новые — в `summary.certification`.

## Замеры

| Замер | Результат |
|---|---|
| replay 3b `--craft off`, в процессе | 2.7 с; market 95, rule 98, unknown 106 (= 89 M + 17 craft-строк M) — совпадает с M по рынку; QA offline 7/7 pass; legality: изменений против сохранённого состояния нет; quality_certified 3 (guardian, hiero, champion), budget_confirmed 0 |
| то же, `--jobs 3` | 3.7 с, те же числа |
| replay 3b с крафтом (замер пакета) | после разморозки |

## Наблюдение для координатора

Новый `.mjs` в `poe-db/scripts` меняет `runtimeFingerprint` (хэшируются все файлы каталога) — то есть «только новые файлы» во время табло всё равно может оборвать прогон (`Code/data changed during scoreboard run`). Черновик `scoreboard-certify.mjs` был в `scripts` ~1 мин около 19:50 и сразу вынесен; если smoke-mno упал с этой ошибкой — причина здесь. Правило заморозки стоит уточнить: новые файлы — вне `poe-db/scripts`/`poe-db/ui`.

## Запросы на проводку

(после разморозки)

## Открытые вопросы

- quality_certified при strength `unknown` считается (блокирует только `warning`) — буквально по ROADMAP.
