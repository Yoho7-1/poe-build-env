# S3: новые маршруты крафта: Harvest, пары fossil, multimod (25.11.2026)

Сделаны обе фазы. Фаза 1: маршруты живут в craftsim (`experiments/craft-lab/v2/routes.mjs`). Фаза 2: после сообщения мастер-сессии «заморозка снята» в `scripts/craft-estimate.mjs` применён патч `s3-craft-routes-phase2.patch` (из папки заметок сессий, применился чисто). Коммита нет. `experiments/craft-lab/v2/export.mjs` не трогался (его ведёт сессия search-speed).

## Изменённые файлы

- `scripts/craft-estimate.mjs` (фаза 2): `craftEstimate(..., {target})` и маршруты craft-lab v2 в `compareCraftPolicies`, подробности — в разделе «Фаза 2».
- `experiments/craft-lab/v2/routes.mjs` (новый): `craftRoutes(catalog, scenario, {bench, harvest_tags, augments, fossil_pairs, assume})`, `benchFinish`, `withBenchFinish`.
- `experiments/craft-lab/v2/rules.mjs`: новые правила.
  - `bench.metamod_slot` (wiki): метамод занимает слот своей стороны и входит в лимит crafted.
  - `harvest.remove_add_absent` (model): remove/add-крафтов Harvest нет в 3.30.
  - Эвристики `route.policy_heuristic`, `route.fossil_pair_rank`, `route.swap_cost_assumed` (все model).
- `experiments/craft-lab/v2/actions/crafts.mjs`: исправлены id правил. Bench-крафт multimod раньше записывал `meta.full_lock_cost_330`, теперь пишет `meta.multimod` и `bench.metamod_slot`. Cannot roll Attack/Caster теперь пишет `meta.tag_filters`. Поведение симуляции не изменилось.
- `coverage.mjs`, `README.md`, `SOURCES-3.30.md` в v2: описание маршрутов и их источников.
- `experiments/craft-lab/v2/test/routes.test.mjs` (новый, 4 теста). В `test/craft-estimate.test.mjs` добавлен 1 тест. Проверка числа маршрутов в тесте сравнения ослаблена до `>=3`. Если в результате есть `omitted` (так будет после фазы 2), тест дополнительно проверяет семейства маршрутов.

## Маршруты и доверие

Маршрут — это политика craftsim (`{when, action}`) с необязательной заменой цели. Новых игровых правил маршруты не вводят. У каждого маршрута есть `rule_ids`, `confidence` (сколько правил каждого уровня), `approximations` и `assumptions`. Ранжирование кандидатов — эвристика (conf model), это не шанс успеха. Стоимость и успех даёт только симуляция, поэтому класс результата — `estimated` или `unknown`.

| Семейство | Политика | Правила (conf) |
|---|---|---|
| `harvest_reforge:<tag>` | Alchemy → reforge с тегом до цели. Берутся теги из `harvest.tagged_cost`, которые несут все моды целевого типа (тир ≤ цели) в пуле базы. Сортировка: сколько целевых типов покрывает тег, затем цена Lifeforce | `harvest.tagged_reforge`, `harvest.tagged_cost` (wiki), `harvest.meta_first_mod` (coe), `harvest.no_strands` (measured) |
| `harvest_augment:<tag>:<type>` | Chaos, пока не выполнены остальные цели и на нужной стороне нет свободного слота. Затем add/remove с тегом. Условие: моды этого типа нет совсем, иначе семья блокирует добавление | `harvest.augment` (wiki). На influenced-предмете — `omitted: refused_on_influenced_item` |
| `harvest_swap:<from>-><to>` | Финиш свапом сопротивления с элемента, которого нет в цели, при тире ≥ целевого | `harvest.swap` (wiki), `harvest.swap_cost_330` (official). Маршрут строится только при явном `assume.harvest_swap_cost`, стоимость проверяется правилом движка (2×300 Lifeforce). Без assume — `omitted: swap_cost_unpublished_3_30_requires_assume` |
| `fossil_pair:A+B` | Alchemy → Potent Chaotic Resonator с двумя fossil. Fossil, который обнуляет тег, общий для всех модов целевого типа, исключается и попадает в omitted (`fossil_blocks_a_target_type`). Пара остаётся, если суммарная доля весов целевых типов в fossil-взвешенном пуле выше, чем у каждого fossil по отдельности | `fossil.stacking`, `fossil.resonator` (wiki), `fossil.corroded_bypass` (coe), `route.fossil_pair_rank` (model) |
| `alch_chaos+bench[_multimod]` | Цель = natural-моды + `mods:[crafted]`. При двух крафтах сначала multimod (suffix по данным RePoE), затем крафты. Сначала проверяется, что свободных слотов хватает на все крафты сразу, иначе Chaos. Больше двух крафтов — `omitted` (лимит 3 вместе с multimod) | `meta.multimod`, `bench.metamod_slot`, `bench.one_crafted` (wiki), `bench.fixed_mod` (data), `meta.recipes_330` (official) |

Что `omitted` (не придумано):
- `harvest_remove_add` и `harvest_keep_side_reforge`: этих крафтов нет в списке Harvest реестра (wiki 3.29), и заметки 3.30 их не добавляют (`harvest.remove_add_absent`). Это вывод из отсутствия упоминаний, поэтому conf model.
- `multimod: needs_two_bench_crafts`, если bench-крафтов меньше двух.
- Тип без Harvest-тега: `no_harvest_reforge_tag_for_type` или `no_harvest_augment_tag_for_type`.
- Цель из одного типа: augment-финиш бессмыслен (`needs_two_or_more_target_types`).
- Не equipment-база: Harvest не строится.
- Свап урона не генерируется. Отдельной причины в omitted для него нет. Элементные сопротивления, которые тоже входят в цель, не используются как источник свапа.

## Проверено

- После фазы 2: `node --test test/craft-estimate.test.mjs experiments/craft-lab/v2/test/v2.test.mjs experiments/craft-lab/v2/test/routes.test.mjs` — 29/29.
- `node --test experiments/craft-lab/v2/test/v2.test.mjs experiments/craft-lab/v2/test/routes.test.mjs` — 24/24.
- `node --test test/craft-estimate.test.mjs` — 5/5 на текущем `craft-estimate.mjs`. Тот же тест на пропатченной копии (временная копия в `test/`, удалена) — 5/5.
- В routes.test проверено:
  - все `rule_ids` зарегистрированы, все политики проходят `validateCondition` и `normalizeAction`;
  - Frigid исключён для цели Fire Resistance;
  - swap без assume или с неверной стоимостью — omitted;
  - augment на Shaper-предмете — omitted;
  - multimod-финиш на rare с выполненными natural-модами доходит до цели 2/2 и тратит Divine;
  - 3 крафта или общая семья — omitted;
  - все сгенерированные маршруты проходят лёгкий прогон без `action_rejected`.
- Smoke пропатченного `compareCraftPolicies` (Hubris Circlet: Life T3 + Fire Res T3 + crafted Mana, 4 эпизода × 15 шагов, ≈2.3 с): 7 маршрутов, все `estimated` или `unknown`, отказов 0, `best:null` (нет Chaos-цен). Пять omitted с причинами.

## Допущения и ограничения

- Игровых проверок нет (`game_validated:false`). Ранги пар fossil и выбор тегов — эвристика. Пара может оказаться хуже одиночного fossil по цене, это покажет только симуляция с ценами.
- В Harvest reforge и Harvest augment не проверяется доступность Lifeforce на рынке. Lifeforce учитывается в craftsim-единицах. В Chaos оно пересчитывается, только если в снимке есть точные котировки.
- Bench-финиш считает рецепты разблокированными (`all_assumed`), как и раньше. Замена существующего crafted-мода (Scouring-доплата) не моделируется.
- Пары fossil — только Chaotic-резонатор после Alchemy. Сначала Alchemical, тройки и четвёрки fossil не генерируются.
- Во время проверки патча на 1–2 с создавался временный файл в `poe-db/scripts/` (`.craft-estimate.phase2.tmp.mjs`), он сразу удалён. Если fingerprint S7 снимался в этот момент, его стоит пересчитать.

## Фаза 2 (применена)

Что изменилось в `craft-estimate.mjs`:
- `craftEstimate(..., {target})` — замена цели (нужна для bench-финиша). Цель валидируется. При замене bench-крафты считаются в симуляции, а не добавляются по цене рецепта.
- `compareCraftPolicies(..., {routes:{harvest_tags:1,augments:1,fossil_pairs:1}, assume})`:
  - добавляет маршруты из `craftRoutes`, передаёт в них bench-моды из `acquisition.operations`;
  - добавляет в строки поля `family`, `route_confidence`, `assumptions`;
  - добавляет в результат список `omitted`;
  - `routes:null` выключает новые маршруты.
- CLI `agent.mjs` патч не трогает. Флаг для `assume.harvest_swap_cost` можно добавить позже.

## Пакет29 — knowledge facade, 26.11.2026

Локально реализован общий read-only knowledge CLI поверх pinned craft-lab catalog, без копирования базы или импорта новых источников. K0 inventory: 1707 craftable bases, 41336 mods (все domains), 782 bench recipes, 1183 currency/resource records, 69 currency handlers, 107 essence records, 445 fossil records (named count отдельно), 115 rules; 90 rules имеют прежний patch provenance. Эти числа не доказывают игровую полноту или доступность лиги. Matrix сохраняет unknown search coverage и gaps.

K1: in-memory индексы mod/base/spawn/generation/stat/group/domain/side/class; точные AND filters, поиск базы/class и mod stats/groups/tags; при base/ilvl/influence допустимый пул, weights и tier считает прежний engine. Источники мода связывают точные Bench/Essence IDs, Harvest tags и Fossils с явным blocks_tag/changes_tag_weights. Связь по тегу не объявляется способом гарантированно получить мод.

K2: каталог всего локального Bench с фильтрами class/base/tag/stat, provenance, base cost, unknown unlock; 42 Harvest entries из существующих rules (включая 12 элементальных swaps с неизвестными конкретными Lifeforce types). Costs и applicability на scenario через старые costOf/session step; corrupted socket surcharge, unlock, item constraints не обходятся. Harvest наследует patch/confidence, не переаттестован как 3.30 game fact.

K4 частично: bounded fixed-route samples через тот же engine, учёт уже потраченного при ошибке, target success fraction при заданной target, resource totals/means и monetary sample quantiles. Новый ресурсный price contract описан в LOCAL-PRICES; unknown total null, synthetic только в tests. No optimal-policy/acquisition/affordability claim.

Проверки: syntax agent/knowledge; 7/7 targeted crafting-knowledge tests (pool parity, namespaces, provenance, Harvest unknown, dated prices, corrupted Bench/unlock, fixed-route failure spend); локальный CLI smoke Harvest life reforge на neutral Vaal Regalia: model_probe_pass, 75 Wild по прежней таблице, money unknown, 6 cited rules. Evidence research/lab/ui/checks/knowledge-inventory.json и knowledge-smoke/report.json; цены не собирались. Full suite, PoB search и обучение не запускались.

Осталось: внешняя актуальность рецептов/числовых таблиц не перепроверена; recipe unlock sources unknown; база не расширилась новыми независимыми фактами, расширились связи/доступность знаний для ассистента. Полнота Bench handlers не доказана для всех 782 recipes. Источники модов не покрывают все специальные способы. Нет автоматического использования новых source-links всем поиском билдов и нет оптимизации route policy/risk. Продолжать со сверки Bench/Harvest, provenance и недостающих операций; сеть требует отдельного запроса пользователя.

## Пакет30 — item-goal routes и recipe coverage, 26.11.2026

- `knowledge coverage`: распределение всех782 Bench recipes по9 семействам handlers, missing modifier references, master/bench_tier из pinned data, source hash, Harvest cost/evidence и actionable gaps. Composite/unknown families явно unsupported. Текущие9 семейств: sockets5, links5, colours4, explicit748, remove crafted1, enchant15, remove enchant1, rarity1, rare reroll2. Наличие handler не означает проверку всех recipe/item combinations.
- Локальная проверка raw knowledge bench record и pinned catalog: master/bench_tier есть; unlock locations не установлены. Эти поля не превращены в acquisition proof. Исторические Harvest rules сохраняют patch provenance. Новых внешних фактов нет.
- `knowledge plan --file scenario.json`: требует item и target; рассматривает class-compatible Bench и Harvest, каждое действие исполняет через существующий session.step. Unlocks, mirrored/corrupted, rarity, affix/meta/socket и resource budget проверяет прежний engine. Принятые кандидаты получают bounded seeded one-step route samples, ресурсные расходы и target successes. Вывод ограничен limit с omitted; rejected сгруппированы по причине. Это работает через CLI для подбора ассистентом; автоматический item-acquire/search ещё не подключён.
- Route дополнен optional intermediate condition: reached и retained отдельно; учёт start_cost, resource_budget_stops и явное отсутствие adaptive recovery/retry. Нулевые записи разрешённого start_cost больше не ломают priceResources; они исключены из расходов, неизвестные цены остаются unknown.
- Evidence: research/lab/ui/checks/knowledge30-{coverage,scenario,plan}.json. Offline smoke: Vaal Regalia, unlock0, sockets2,2 episodes. Targeted knowledge group:9 pass до выявленного нового zero-start-cost дефекта; исправление проверено2 route tests; отдельный Harvest control pass. Syntax check pass. Не суммировать пересекающиеся tests. Полный suite/PoB/benchmark не запускались.
- Gaps: recipe unlock evidence; swap Lifeforce identities; per-family exhaustive controls; acquisition, multi-step policy/recovery/retry, monetary risk/route comparison, automatic search integration. K0-K4 и S8 не завершены. Следующий пакет: подключить item-goal candidates к existing acquisition planner и одинаковому route comparison с явной стоимостью стартового item и partial outcomes.
