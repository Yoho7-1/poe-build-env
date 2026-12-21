# S3: оценка маршрута крафта, bench-добавления, пакеты rare (25.11.2026)

Файлы: `scripts/craft-estimate.mjs` (новый), `scripts/design-acquisition.mjs`, `test/craft-estimate.test.mjs` (новый), `test/design-acquisition.test.mjs`. Другие файлы не менялись; коммита нет.

## Что работает

- `craftEstimate(acquisition, {episodes=40, seed=1, policy='alch_chaos', max_steps=50, prices=null})`. Запускает модель Craft Lab v2 на `acquisition.craftsim_scenario`. Цикл эпизодов повторяет `train()` из craft-lab v2: тот же вывод seed эпизода и те же `createSession/step/meets`. Новых правил крафта нет. Тест проверяет, что outcomes и total_spent совпадают с `train()`. Цикл продублирован, потому что `train()` не отдаёт расход по эпизодам, а он нужен для распределения.
  - Вывод (`poe-craft-estimate/1`): model, contract, policy и её правила, seed, episodes, max_steps, `game_validated:false`; `simulation` — outcomes, success_rate, wilson_95, steps, расход всех попыток (mean/p50/p95/max по валютам), total_spent, rejections; `rules` с confidence и patch, `rules_by_confidence`, `approximations`; `never:['exact','within_budget']`.
  - `cost.class` бывает только `estimated` или `unknown`. Если успехов нет: `status:'unknown'`, `cost.per_success:null`, а расход неудачных попыток виден только в `simulation`. Если `complete:false`, нет сценария или нет целевых тиров: `not_estimable`.
  - Стоимость считается в единицах craftsim (число валют) по renewal ratio: весь расход, включая неудачные и оборванные эпизоды, делится на число успехов. К этому прибавляется точная стоимость рецептов bench crafts из acquisition. Если bench crafts больше одного, multimod-craft не учтён (это записано в note).
  - Chaos появляется, только если передан `prices` (адаптер `priceAdapter()` над локальным снимком, read-only, без сети) и у каждой валюты есть котировка `exact` с датой. Chaos Orb = 1 по определению. Если хотя бы одна валюта без цены — `chaos:null` и `missing`. Если `inconsistent_currency_conversion` по Currency — пересчёт не делается.
  - Политики: `alch_chaos` (Alchemy, затем Chaos до цели) или массив правил craftsim. Лимиты: episodes 1..2000, max_steps 1..500, episodes×max_steps ≤ 20000. Скорость примерно 3–4 мс на шаг.
- `rareVariants({..., bench:N})`. При N>0 добавляются до N соседей, которые занимают одну открытую сторону (prefix/suffix) bench craft'ом. Для каждого mod type берётся старший рецепт класса предметов. Пропускаются: семьи и типы, уже стоящие на предмете; meta-crafts (`ItemGeneration*`); предметы, на которых уже есть crafted mod (`coverage.bench.skipped='crafted_mod_present'`). Строка `{crafted}…` дописывается в конец explicit-блока, текст заново разбирается appraise. В operation записаны recipe {id, master, bench_tier, cost} и `cost_class:'exact_recipe_currency'`. При `bench:0` (по умолчанию) пул прежних вызывающих не меняется.
- `rarePackages(groups, {limit=4})`: пары соседей двух разных слотов в одном `changes.replace_items`, с acquisition каждой части, round-robin по парам слотов, с ограничением limit. Результат — обычные proposals, которые можно передать в `packages()` из design-search (он не менялся).
- CLI: `item acquire --xml X [--slot S] [--variants N] [--bench N] [--packages N] [--estimate [--episodes N] [--seed S] [--max-steps N] [--policy alch_chaos] [--convert]]`. Строка в `acquireHelp` обновлена. `acquireCommand` стал async (agent.mjs ждёт результат через await).
- `attachCraftEstimates(doc, opts)` — чистая функция для `poe-quote-requests/1`. Добавляет `craft_estimate` к rare-строкам с acquisition. Оценивается не больше `limit` строк (по умолчанию 8), остальные получают `status:'omitted'`. Ошибки превращаются в `not_estimable`.

## Проверки

- `node --check` для craft-estimate.mjs и design-acquisition.mjs — pass.
- `node --test test/craft-estimate.test.mjs` — 3/3: детерминизм и совпадение с `train()`; невозможная цель (weapon-only тип на шлеме) даёт unknown; пересчёт в Chaos только из exact-котировок, отказ при inconsistent; attachCraftEstimates.
- `node --test test/design-acquisition.test.mjs` — 4/4. Новый тест: bench-соседи, пропуск при уже имеющемся crafted mod, пакеты двух слотов.
- Smoke: `item acquire --bench 1 --packages 2 --estimate --convert` на PoB-сохранённом XML из теста. Для шлема с четырьмя T3 и 10×20 эпизодами получено честное unknown. Отдельная проба (2 natural + bench Mana, 20×40): success 0.35, 89.4 Chaos + 2.86 Alchemy на успех плюс bench 2 Chaos. По локальному снимку Currency от 24.11 это ≈ 92.3 Chaos (`estimated`).

## Ограничения

- Модель не прошла проверку в игре. Цель — только natural affixes с `tier_scope base_ilvl` (min_tier по типу), без точных значений ролла. Implicits (eldritch), anoint, sockets и quality в маршрут не входят. Influence, fractured и corrupted дают not_estimable через complete:false.
- Политика одна — общий chaos spam, а это верхняя оценка для многих предметов. Политики essence, fossil и harvest можно передать массивом правил, но автоматически они не выбираются.
- Renewal ratio при малом числе успехов неустойчив (флаг `low_sample`, если успехов меньше 5). Оборванные эпизоды учтены в расходе, но не продолжены.
- Bench: одно добавление, ролл по максимуму, разблокировка рецепта не проверяется (`all_assumed`). Multimod и замена существующего crafted mod не моделируются.
- Пакеты — только пары слотов. Цена пакета — это котировки обоих вариантов, а не сумма оценок.
- В `OMITTED` записи acquisition изменён текст первого пункта (теперь указывает на `--estimate`). Это меняет содержимое manifest acquisition, но не variant.

## Как подключить (для основной сессии; эти файлы я не правил)

- price-finalize.mjs, внутри `persist()`: вместо `atomicJson(path.join(dir,'quote-requests.json'),quoteRequests(rows))` писать
  `atomicJson(path.join(dir,'quote-requests.json'),attachCraftEstimates(quoteRequests(rows),{episodes:40,seed:1,max_steps:50,limit:8}))`
  с `import {attachCraftEstimates} from './craft-estimate.mjs'`. `persist` вызывается многократно, поэтому лучше кэшировать результат по `id+variant` (или считать только при финальном persist), иначе каждый вызов будет прогонять симуляцию заново. Пересчёт в Chaos — опционально: `const prices=await priceAdapter()` один раз, передать `{prices}` и в конце `prices?.close()`. Ledger и `within_budget` оценка не меняет и не должна.
- design-search.mjs `proposeBuildMoves` (rares): чтобы включить bench-соседей в поиск, передавать `rareVariants({text,slot,limit:2,offset:round,bench:1})`. Пакеты — `rarePackages(perSlotResults,{limit:2})` в пул moves. Сейчас это выключено, и поведение поиска не изменилось.
