# Цена rare через крафт (SYSTEM-ROADMAP п. 2), 09.12.2026

Сделано без коммита. Сеть не использовалась. Gates, denominators и сертификация не менялись.

## Что сделано

- Новый `scripts/rare-craft-price.mjs`:
  - `rareCraftPrice(acquisition, …)`. Оценка = база нужного ilvl (BaseType snapshot или `omitted` по запросу) + расход лучшего маршрута на один успех. Bench-крафты симулируются внутри маршрута, неудачные попытки включены. В бюджет идёт p90 bootstrap-распределения расхода на успех (`spendPerSuccess`, детерминирован по seed).
  - Лучший маршрут — минимальный p90 среди маршрутов, у которых ≥5 успехов и свежие цены Currency. Остальные маршруты могут только удешевить крафт, поэтому выбор даёт верхнюю оценку.
  - Результат: `cost_class: craft_estimated` либо unknown/not_estimable с причиной (`currency_price_unknown`, `low_sample`, `no_success_in_episodes`, `influence`, `fracture`, `corrupted`, `implicit_source_unverified`, `implicit_outside_route`, `item_structurally_impossible`).
  - Sockets/links/colours, quality, anoint и enchant не моделируются. Они попадают в `excluded_operations`, а сумма считается нижней границей (`total.complete:false`). Устаревшая база обрабатывается так же.
  - `craftPricingOptions(request)`. `acquisition_mode: craft|buy|null`, `craft_pricing: {k:{low,high,source,date}, base_cost, routes: alch_chaos|basic|full, episodes, seed, max_steps}`. Без k действует `DEFAULT_K` (0.5–2) с `provenance: assumed` и текстом источника.
  - `modeIntervals`: craft — k=1; buy — `[min(lo, k_low·lo), k_high·hi]`.
  - `priceCraftRequests`: `craft_price` на rare-строках quote-requests. Кэш по id+variant+опциям+snapshot, ограничение `limit`. `market_reference` не трогается.
  - `craftBudget` (`poe-craft-budget/1`): confirmed quotes ledger плюс craft-оценки. `estimated_within_budget` — только если все компоненты оценены полностью и feasibility pass. `estimated_over_budget` — если нижняя сумма выше бюджета. Иначе unknown. Без режима считаются оба режима; вердикт выдаётся, только если он совпадает в обоих (`mode_invariant`), иначе `acquisition_mode_unknown`.
  - `calibrateK(observations)` и `calibrateCommand`. k = датированная quote / craft p90 того же variant по классам (слот, число тиров, bench). Класс с <3 строками помечается `low_sample`. Строки без даты, вне окна или не в Chaos отклоняются. На выходе — `lab_record` в формате `lab`.
- `craft-estimate.mjs`: опция `keep_episodes` (расход по эпизодам). `priceAdapter()` отдаёт `base` (BaseType), `key` (id snapshot) и `now`. Исправлено: при `essences:0` одна essence-политика всё равно добавлялась.
- `price-finalize.mjs`: `craftPricedRequests` и `craftBudgetReport`. В `persist()` quote-requests получают `craft_price`, а `report.craft_budget` строится для выбранного кандидата (или кандидата 0). Запрос валидируется на входе.
- `design-workflow.mjs`: `report.craft_budget`, `report.craft_estimates` (`craftEstimateCounts` — счётчики для табло) и строка «Оценка через крафт» в guide-RU. Запрос валидируется на входе.
- `price-ledger.mjs`: файл цен с `cost_class: craft_estimated` отклоняется: оценка не может стать quote.
- `design-acquisition.mjs`: `item acquire --craft-price [--routes …] [--mode craft|buy] [--k-low --k-high --k-source]`.
- `LOCAL-PRICES.md`: раздел «Цена rare через крафт».

Включается только запросом (`craft_pricing`, `acquisition_mode` или прежний `craft_estimates`): симуляция занимает около 30 с на rare при `routes: basic`.

## Тесты

- `node --check` проходит для всех изменённых scripts.
- Новый `test/rare-craft-price.test.mjs` — 11/11. Покрыто:
  - контракт request;
  - bootstrap;
  - p90+base и интервалы режимов;
  - stale Currency, low_sample, stale base, sockets;
  - not_estimable;
  - кэш и limit;
  - kit-вердикты;
  - калибровка;
  - отказ ledger;
  - реальная симуляция на фикстурных ценах;
  - проводка finalize/workflow на локальном (устаревшем) snapshot.
- Целевые: `craft-estimate`, `price-ledger`, `design-acquisition`, `design-workflow`, `craft-lab v2 routes` — всё pass (32 + 15). Полный `node --test` не запускался: это делает мастер.

## Замер на Saboteur (офлайн) против прогноза

Прогноз записан до замера: `research/lab/plan-20261209/craft-pricing-forecast.json`. Замер: `craft-pricing-measure.mjs`, результат в `craft-pricing-measure-basic.json/.log`. Вход — `prototype.xml` поставки `saboteur-market-control`; routes basic, 40 эпизодов, seed 1, 248 с на 9 rare.

| | Прогноз | Факт |
|---|---|---|
| Rare | 9 | 9 (Amulet — unique) |
| not_estimable до симуляции | 2 (Gloves, Boots: incomplete) | 2 (Gloves, Boots: `implicit_outside_route` — Hellscape/eldritch implicit; после item-legality запись стала complete, причина точнее) |
| Маршрут с ≥5 успехами | 3–5 (Helmet, Body, Belt; Weapon 1 неясно) | 3: Helmet (Anger 16/40), Body Armour (Greed 15/40), Belt (Hatred/Wrath 11/40) |
| Ноль успехов | Weapon 2, Rings | Weapon 1, Weapon 2, Ring 1, Ring 2 (`no_success_in_episodes`) |
| Оценки в Chaos | 0 | 0: у трёх оцениваемых `currency_price_unknown` (snapshot Currency от 24.11 устарел) |
| База | unknown | `stale_base_price` у всех 7 симулированных |
| Kit-вердикт | unknown | unknown (`unpriced_components`), confirmed budget не изменился |

Итог: при свежих ценах Currency 3 из 9 rare получили бы оценку. Body Armour даже тогда осталась бы нижней границей: не моделируется 6L. Helmet тоже: sockets. Belt был бы полным, если база свежая. Saboteur estimated-вердикт пока не получает. Причины записаны у каждой строки; ни одна оценка не стала pass, quote или нулём.

## Запросы на проводку (мне эти файлы не принадлежат)

Подробно — в заметке `craft-pricing-wiring.md` (папка заметок сессий).

- `agent.mjs` — перед `if(command==='price'&&priceOperations.has(rest[0]))`:
  `if(command==='price'&&rest[0]==='craft-calibrate') return import('./rare-craft-price.mjs').then(m=>m.calibrateCommand(rest.slice(1)));` и строка помощи из `calibrateHelp`.
- `design-blueprint.mjs validateRequest` (по желанию; finalize и workflow уже валидируют): `craftPricingOptions(r); r.acquisition_mode ??= null; r.craft_pricing ??= null;`.
- `scoreboard.mjs`: отдельный счётчик `budget_by_craft_estimate`. Это число задач с `report.craft_budget.status ∈ {estimated_within_budget, estimated_over_budget}`. Плюс `rares_with_craft_estimate` / `rares_unknown_with_reason` из `report.craft_estimates` (`estimated`, `unknown`, `by_reason`). `omitted` показывать как omitted. Задачам с бюджетом нужен `"craft_pricing":{"routes":"basic"}` в request, иначе оценка не запускается.

## Ограничения

- Модель craft-lab-v2 не проверена в игре. Цель — типы и тиры, без точных роллов. Маршруты: basic = alch_chaos + 2 essence + 1 fossil. `full` добавляет Harvest и пары fossil (~60 с на rare).
- Не моделируются sockets/links/colours, quality, anoint, enchant и eldritch/corrupted implicits. При их наличии оценка — нижняя граница, вердикт «within» невозможен. Следующий шаг — bench-стоимость sockets/links (recipes уже есть в craft-lab).
- База: медиана BaseType на ближайшем ilvl не выше `item_level_min`. Это приближение: нижний ilvl может не дать нужные моды.
- 40 эпизодов: при малой доле успеха маршрут становится `low_sample` или `no_success_in_episodes`. Это не доказывает, что крафт невозможен.
- k не откалиброван (`assumed`): пользовательских quotes нет. Калибровка проверена только на фикстурах.
- Chaos требует свежих цен Currency и BaseType. `price refresh` — только по запросу пользователя.
- Связь с поиском (`item acquire` и генератор предпочитают более дешёвых соседей) не делалась: это вход для п. 3.
