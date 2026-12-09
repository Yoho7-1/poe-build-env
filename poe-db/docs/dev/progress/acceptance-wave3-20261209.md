# Приёмка волны 3b (09.12.2026)

Код `3ed0b09` (волны 2b и 3: D+F, E, G, H, I и проводка координатора), fingerprint 223151b6. Табло: private `research/lab/benchmarks/scoreboard-wave3-20261209`, 160 + 24 + 30 расчётов, baseline — волна 2. Время — 17.4 мин, 1880 расчётов. QA — 42 расчёта. Прогноз записан до прогона и один раз пересмотрен, тоже до прогона, после офлайн-замера G: private `research/lab/wave3-20261209/forecast.json`.

## Итог против прогноза

| Метрика | Прогноз (пересмотр) | Факт | Совпал |
|---|---|---|---|
| replay-valid | 10 (9–10) | **7** | **нет**: elem, necro, occultist дали `no_prototype` |
| request-fit pass | 9 (8–10) | 6 pass / 4 unknown | нет, причина та же |
| certified | 0 (0–1) | 0 | да |
| budget confirmed | 0 (0–1) | 0 | да |
| slayer Boss DPS | 25–54M | **44.2M** | да |
| deadeye Boss DPS | > 31k | **1.88M** (ремонтированный source-2) | да |
| jugg Boss DPS | — | **4.74M** (было 0.81M, ремонт seed) | — |
| strength_warnings | 0–2 | 0 | да |
| QA | 10/10 conditional | 7/7 pass, conditional; 3 no_delivery | по доставленным да |

Медиана Boss DPS по доставленным задачам: 1.88M. Saboteur: 32.5k → 20.0k, ниже порога предупреждения.

## Регрессии

1. **no_prototype в 3 задачах.** Все прототипы отклонены. В волне 2 у каждой задачи проходил хотя бы один:
   - **occultist:** `--seed` прошёл в волне 2, теперь `mana_not_sustained` −114.9/s. Вероятно, изменился расчёт после контракта v2 (восстановление групп в worker) или поменялась легализация предметов;
   - **necro:** `--source-3--seed` прошёл в волне 2, теперь «0 supports on the main skill». В волне 2 у seed было 1 support (elem source-3: те же 1 → 0). Подозрение: восстановление порядка групп или `mainSocketGroup` в `pob-worker.lua` срабатывает там, где не должно;
   - **elem:** `--source-2--seed` теперь честно `item_unavailable_in_league`: abyss jewel с `legacy_explicit_range` (пакет H). Ремонт seed не заменяет jewel в абисс-гнезде. Scratch `elementalist` получил `requirements_unmet` (Culling Strike, Dex) — возможно, из-за меньшей доли jobs после резерва ремонта.
2. **`market_snapshot_confirmed` = 0 в реальном прогоне**, офлайн было 29. В задачах табло league/platform = null. Ledger (`price-ledger.mjs`) пишет `market_context_or_components_missing`, хотя `quote-requests.json` берёт рынок из локальной базы цен (`Covens of Umbra`/pc). Нужна проводка контекста рынка в ledger, как в `marketReferences`.

## Бюджет (`price_classes` табло)

У 7 задач: `rule_confirmed` 98 (vendor gems), unknown 201 — rare/tree 116, flask/magic 22, нет строки или неоднозначно 63. Craft estimate посчитан у 1 задачи (Saboteur, `craft_pricing` в request): 3 из 9 rare.

## Что дальше

План волны 4 — в `NEXT-SESSION.md`.
