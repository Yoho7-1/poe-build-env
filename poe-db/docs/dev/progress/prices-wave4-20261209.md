# Пакет M: дешёвые рычаги цены (волна 4, 09.12.2026)

План P1 в `SYSTEM-ROADMAP.md`. Прогноз (записан до кода и замера): `research/lab/wave4-20261209/M-forecast.json`.

## Ход работы

- [x] Прогноз
- [x] 1. Контекст рынка в ledger из локальной базы цен
- [x] 2. Флаконы: `flask-craft-price.mjs`
- [x] 3. Tattoo/Runegraft
- [x] 4. Guard абсурдных верхних границ
- [x] Целевые тесты (55/55)
- [x] Замер, запросы на проводку

## Что сделано

1. **Контекст рынка** (`price-ledger.mjs`): `localMarketContext()` + `pricingContext()`. Если request, CLI и quotes оставляют `league/platform = null`, snapshot- и craft-оценка берут рынок локальной базы цен (`LEAGUE`/`DEFAULT_PLATFORM` из `prices-model.mjs`, тот же, что у `priceContext` в `marketReferences`), только если для него есть снимки. Явная половина контекста не переопределяется (другой league → fallback не применяется). `league/platform` ledger остаются явными (null = неизвестное предпочтение); использованный рынок — в новом поле `pricing_context {league, platform, source}`. User quotes по-прежнему требуют явного контекста. Отключение: `quoteKit(..., {localContext:false})`; тесты/реплеи — `localContext:{league,platform}`.
2. **Флаконы** (новый `flask-craft-price.mjs`, подключён в `craftPrices` ledger; не-флаконы magic по-прежнему идут в `magicCraftPrice`). Итог = база у NPC (≤ 1 Chaos Orb, assumed) + p90 маршрута Transmutation→Alteration (`magicCraftPrice` с `base_cost:'omitted'`) + quality: 1 Glassblower's Bauble на 1% (нижняя граница прироста при любом правиле редкости/уровня, cap 20) + enchant: **bench craft** Niko (рецепт из `crafting_bench_options`, точная цена: 5 Instilling Orb + 5 Glassblower's Bauble для всех 15 «Used when …»). Instilling Orb — не случайный орб, а валюта рецепта, поэтому вероятностей нет. Unknown с причиной: quality > 20 (`quality_above_currency_cap`), enchant не из рецептов, anoint/eldritch implicit/sockets, `flask_base_item_level_above_npc_assumption` (нужный уровень предмета > 60 — уровень предмета у NPC в локальных данных не записан, принят консервативный 60; база с выпадения не оценивается), неудача маршрута (`no_success_in_episodes`, `low_sample`). Tincture не флакон — `null`, старый путь.
3. **Tattoo/Runegraft**: poe.ninja отдаёт оба типа только как exchange overview (Tattoo 53 строки, Runegraft 31; stash item overview — HTTP 404). `fetch-economy.mjs` `treeTransformationCategories`, `price-refresh.mjs` (exchange → stash), `prices-model.mjs` `KIND_CATEGORIES.tree_transformation`, `price-market-confirm.mjs` `marketComponent`: строка `Tattoo of …`/`Runegraft of …` — именованный компонент; остальные трансформации — unknown с причиной. `price refresh --categories Tattoo,Runegraft` 09.12 18:57 UTC: снимки Tattoo `e625ed6d…` (53), Runegraft `9db7f403…` (31), ошибок нет. Это меняет `poe-db/data/workbench-3.30.sqlite` (fingerprint табло).
4. **Guard** (`price-ledger.mjs` `upperBoundGuard`, `guardCeiling`): верхняя граница крафта выше цены Mirror of Kalandra того же рынка (датированная строка Currency; без строки — 1e6 chaos, assumed) на единицу — ошибка модели. Строка остаётся unknown: `craft_upper_bound.reasons = ['implausible_upper_bound_above_mirror_price']`, `guard`, `flagged_quote` (значение видно, ничего не обрезается). Счётчик `craft_upper_bound_confirmation.implausible_flagged`, использованный потолок — `guard.ceiling_used`. На 09.12 Mirror = 391 393 chaos: 3.2·10¹¹ и 9.1·10⁶ из волны 2 помечаются, 2.1·10⁵ — нет.

## Тесты

`node --check` всех изменённых модулей. Целевые: новый `prices-wave4.test.mjs` (5) + `price-ledger`, `price-market-confirm`, `craft-upper-bound`, `feasibility-budget`, `vendor-gems`, `design-acquisition`, `tree-transformation-manifest`, `prices-model`, `price-refresh` — 55/55 pass.

## Причина нуля на приёмке 3b

`quoteKit` получает `league/platform` только из request, CLI или файла quotes. У задач табло они `null` (неизвестное предпочтение), поэтому `marketRefs` и `craftPrices` отключались (`market_context_or_components_missing`, `market_context_or_rare_components_missing`). `marketReferences` в `price-finalize.mjs` брал контекст из локальной базы цен (`priceContext` по умолчанию: Covens of Umbra / pc), отсюда офлайн 29 (волна 2) / 36 (3b, в `quote-requests.json`) подтверждений против 0 в ledger.

## Замер против прогноза (офлайн, 09.12 ~19:00–19:40 UTC)

`research/lab/wave4-20261209/M/measure.mjs`: для каждой из 7 задач 3b с `report.budget` ledger пересобран из `prototype.xml` (тот же `xml_sha256`) текущим кодом, request задачи, без quotes; локальная база цен — снимки 09.12 (Currency/BaseType 15:14, Tattoo/Runegraft 18:57). Итог — `measure-summary.json`, по задачам — `measure-<task>.json`. Подсказка, а не прогноз приёмки (P0): у табло другие прототипы и время. Во время замера сессия N меняла `rare-craft-price.mjs`/`craft-estimate.mjs` (код не заморожен), поэтому цифры крафта rare после её пакета могут сдвинуться. Целевые тесты повторены после её правок: 55/55.

| | 3b (приёмка) | прогноз | факт |
|---|---|---|---|
| market_snapshot_confirmed: unique/gem/gem quality | 0 | 36 (30–40) | **36** (gem 25, gem quality 7, unique 4) |
| market_snapshot_confirmed: Tattoo / Runegraft | 0 | 0 (0–59; p категории 0.5/0.4) | **55 / 4** (категории есть) |
| craft_upper_bound_confirmed: rare (из 57) | 0 | 6 (2–10) | **5** |
| craft_upper_bound_confirmed: флаконы (из 22 magic) | 0 | 14 (10–18) | **12** |
| guard: помечено | — | 1 (0–3) | **2** (hiero Body Armour 3.2·10¹¹, saboteur Body Armour 9.1·10⁶) |
| unknown (всего строк 299) | 201 | — | **89** |
| задач без unknown | 0 | 0 | **0** |

Итого классы: market 95, craft 17, rule 98, unknown 89 (было 0 / 0 / 98 / 201). Прогноз недооценил Tattoo/Runegraft: категория есть, все 59 имён сопоставились.

**Что осталось unknown (89):** rare 52 (`no_success_in_episodes` 20, `structure_unknown` 20, fracture 5, eldritch implicit 2, guard 2, low_sample 1, influence 1, sockets lower bound 1); unique 19 (`delivered_operations_not_in_snapshot` 8 — anoint/enchant/crafted/corruption, `snapshot_not_exact_variant` 9, ambiguous 1, нет строки 1); gem 8 (нет строки варианта 5, ambiguous 3); magic 10 (уровень базы > 60: 7, structure unknown 2 — Rosethorn Tincture и флакон с несопоставленной строкой, quality 23: 1).

**Время:** ledger с крафтом — 11–17 мин на задачу в одном процессе (champion 734 с, guardian 838 с, hiero 657 с, saboteur 1040 с); задачи без оцениваемых rare — 2–9 с. См. запрос на проводку 1.

## Запросы на проводку

1. **design-generate.mjs (сессия O) — время табло.** После правки контекста ledger в финальном цикле (`design-generate.mjs` ~1450 и ~1518) `quoteKit` начнёт симулировать крафт rare и флаконов **для каждого прототипа** (4–9 на задачу, ~30 с на rare; memo только по одинаковому содержимому). На 3b это было выключено случайно, из-за отсутствия контекста. Чтобы табло не выросло в разы, предлагаю считать крафт только у выбранного кит-кандидата, а остальным передавать `craft:false`:
   ```diff
   -        const ledger=bound?quoteKit(kitManifest(xmlFile,{requiredWeaponSets:request.acquisition?.required_weapon_sets??[]}),localPrices,{request,budgetChaos:request.budget?.currency==='chaos'?request.budget.amount:null}):null;
   +        const ledger=bound?quoteKit(kitManifest(xmlFile,{requiredWeaponSets:request.acquisition?.required_weapon_sets??[]}),localPrices,{request,budgetChaos:request.budget?.currency==='chaos'?request.budget.amount:null,craft:r.selected_for_delivery?'auto':false}):null;
   ```
   (и так же на ~1518; `selected_for_delivery` — условное имя: признак кандидата, который пойдёт в `report.budget`). Альтернатива без правки генератора — пересчитывать ledger выбранного кита в `design-workflow.mjs:89`: `report.budget=quoteKit(kitManifest(candidate.xml…),null,{request,budgetChaos})`. Решение — за координатором; без него smoke-табло покажет рост времени.
2. **design-workflow.mjs:96** (из пакета G, всё ещё актуально): передавать `request` в `marketReferences` — `marketReferences(..., {...market, request})`.
3. **scoreboard-qa.mjs** `blockerOf`: Tattoo/Runegraft теперь подтверждаются рынком; блокер `rare_or_tree` стоит разделить на `rare` и `tree` (иначе подтверждённые татуировки не видны в разбивке — хотя `by_class` их уже считает верно).

## Открытые вопросы

1. **Уровень предмета у NPC** (7 флаконов). Допущение 60 консервативно; уровень предмета товаров NPC в локальных данных не записан. Если пользователь подтвердит, что NPC продают флаконы нужного уровня (или правило уровня), поднять `FLASK_RULES.npc_item_level_max` — это +7 строк. Альтернатива — цена базы флакона с выпадения (в feed баз флаконов нет).
2. **База у NPC ≤ 1 Chaos Orb** и «NPC продаёт все базы флаконов» — допущения (provenance `assumed`), записаны в `FLASK_RULES` и в каждой оценке.
3. **Время крафта в ledger** — запрос 1: без решения координатора приёмка 4b заметно удлинится.
4. Guard ловит только явный абсурд (выше Mirror). Граница 2.1·10⁵ (champion, волна 2) проходит; если нужен более строгий порог (например, относительно разброса p90/mean маршрута), это решение владельца модели крафта (N).
