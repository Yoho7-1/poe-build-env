# Диагностика: задачи scoreboard без прототипа

Источник: `research/lab/benchmarks/scoreboard-baseline-20261126/` (baseline). Прогон `scoreboard-e2-20261126` не завершён (`complete` отсутствует; готовы 7 из 10 задач), поэтому диагноз по baseline, различия E2 — в разделе «E2». Код не менялся; на прототипах выполнено ~14 `pob run` (sustained) и чтение `*.state.json`. Строки кода — на момент чтения рабочего дерева (главная сессия может их сдвигать).
Коды `unparsed_item_mods` не разбирались (другая сессия).

## Главные выводы (коротко)

1. **Одна строка валидатора убивает все scratch-прототипы любого запроса с `minimum_requirements` / `mandatory`.** `successCriteria` выдаёт `source:'request'`, а `validateBlueprint` допускает только `profile|default|interpretation` → `blueprint: success criterion source must be profile|default|interpretation`. Это ложный отказ: сами XML собраны и проходят все проверки состояния (guardian) — их выбрасывает исключение после траты калькуляций. Затрагивает guardian, hiero, champion.
2. **Seed-прототипы почти всегда падают на `tree_budget`** (в дереве автора 119–121 очков при доступных 118 на уровне 95). Seed не подрезается под уровень запроса. Один и тот же дефект порождает три кода: `export_not_verified`, `delivery_gate_unconfirmed` и (через gate) всё остальное. Затрагивает 5 задач baseline + 2 в E2.
3. **Бюджетная задача (saboteur) принципиально не может подтвердиться для редких предметов**: `quoteKit` требует котировку по варианту с `delivered_variant`-доказательством и подтверждённой доступностью; у generic rares их нет (`variant_quote_missing` у всех 9+ предметов). Плюс оценка 533c (диапазон 180–885) выше бюджета 300c — частично честный отказ.
4. **Gate `resources` (sustain ≥ 0) режет scratch-прототипы, даже когда запрос этого не требует.** Под новой моделью E2 (use rate ≤ 2/s) scratch elem-fireball, deadeye-barrage, occultist падают только по `resources` — E2 ухудшил, а не улучшил, эти задачи.
5. Мелкие дефекты seed-пути: неизвестный ключ конфигурации (`brandAttachedToEnemy`), падение `ItemsTab.lua:2215`, нехватка бюджета на seed (6 < 9), протёкший бюджет scratch.

---

## Задача guardian-skeletons (Summon Skeletons, Guardian; mandatory resistances_capped)

Коды: `blueprint…source` (scratch), PoB crash (seed 1), `cannot_pay_cost`, `socket_capacity`, `export_not_verified`, `unparsed_item_mods`, `delivery_gate_unconfirmed`.

| Прототип | Что случилось |
|---|---|
| scratch `summonskeletons--guardian` | `error: blueprint: success criterion source…`. XML и `state.json` существуют: все 11 проверок `pass`, failures `[]`, Life 8456, resists 76/75/75, EHP 39 214, ManaUnreserved 517 ≥ cost 42. **Ложный отказ.** Замечание: `CombinedDPS` игрока = 0 (скелеты — minion), DPS берётся из `minion_output`; проверить, что `hardFilters` читает minion-DPS (`no_damage`, `design-blueprint.mjs:360`) |
| seed `82a77c0dbf3a8faa` (лучший, same skill) | `PoB execution failed … Classes/ItemsTab.lua:2215: attempt to index a nil value` — падение PoB-хоста; воспроизводится в E2 (детерминированно) |
| seed source-2 (`91d972bea914a988`) | `cannot_pay_cost unreserved mana -458 < cost 14`; Helmet/Gloves `5 gems exceed 4 sockets`; `tree_budget` 120/118; `item_structural_failure` |
| seed source-3 (`7072a3f29bacdc82`) | `cannot_pay_cost -540 < 14`; `tree_budget` 120/118; Weapon 1 Convening Wand `too_many_prefixes` |

Производящий код:
- scratch: `design-blueprint.mjs:420` (проверка) vs `design-blueprint.mjs:435-437` (`source:'request'` для minimum_requirements/mandatory). Ложный.
- `cannot_pay_cost`: `design-blueprint.mjs:362`. Я прогнал source-3: Mana 1163, **ManaUnreserved −540** (PoB: «You do not have enough Unreserved Mana% to use: Raise Spectre, Animate Guardian, Convocation, Summon Carrion Golem, Summon Stone Golem, Summon Sentinel of Radiance, Summon Elemental Relic, Grace, Vitality …»). Seed берёт весь «utility»-набор автора (резервные минионы/големы/ауры), но без автора-специфичных источников эффективности резерва. **Честный отказ по результату, но генератор должен решать иначе** — снимать резервные utility-группы, пока `ManaUnreserved ≥ cost` (и ≥ 0).
- `socket_capacity`: `design-sockets.mjs:19` (жёсткая таблица `Helmet:4, Gloves:4…`) считает суммарно гемы в группах одного слота автора. Для seed это либо артефакт миграции/сборки групп автора (две группы в одном шлеме), либо реальный дефект; нужно сверить с физическими сокетами (`physical-sockets.mjs:65`) — **не доказано, вероятно частично ложный** (дубль физической проверки).
- `tree_budget`: `design-state.mjs:60-64` (`passive_used > passive_available`); seed не подрезается.
- `item_structural_failure`: `build-feasibility.mjs:29` ← `design-acquisition.mjs:32-39`. Source-3 Convening Wand: операции содержат **4 префикса** (`LocalAddedPhysicalDamage3`, `LightningDamagePrefixOnWeapon2`, `IncreasedManaWeapon7`, `MinionGemLevel1h1`) → `too_many_prefixes`. Реальный предмет с 4 префиксами невозможен: либо проверка неверно сопоставила строку с модом (`ambiguous_mod_grouping`), либо предмет у автора нелегитимен. Не выяснено.

Минимальные исправления:
1. Разрешить `request` в `validateBlueprint` (одна строка) — разблокирует scratch. Тест: `successCriteria({…minimum_requirements:{life:4000}, mandatory:{resistances_capped:true}})` → `validateBlueprint(blueprint)` не бросает; плюс юнит «неизвестный source всё ещё бросает».
2. Подрезка seed-дерева под бюджет (см. ниже F2).
3. Мана-ремонт резервов в seed (F6).

## Задача occultist-essence-drain (Essence Drain, Occultist)

Коды: `delivery_gate_unconfirmed` (scratch), `export_not_verified`+`tree_budget`+`item_structural_failure`+`socket_class_capacity` (seeds), PoB crash `Unknown configuration option: brandAttachedToEnemy` (seed 2), `socket_capacity`.

| Прототип | Деталь |
|---|---|
| scratch | единственный код — `delivery_gate_unconfirmed`, `failed_checks:["resources"]`; **метрики урона пустые**: `boss_dps/rare_dps/weakest_max_hit = null`, mana_sustain −54.6 (baseline). Проверил `pob run`: Life 7305, CombinedDPS 30 082, TotalDot 140 440 (DoT), Speed 2.79, ManaPerSecondCost 189, regen 134.8 |
| seed 1 `7e4cda7a…` | `tree_budget` 121/118; Helmet Praetor Crown: `too_many_prefixes`, `affix_group_conflict:BaseLocalDefences`, `not_in_base_pool:EinharMasterFlatArmour2_`, `…LocalIncreasedEnergyShield9`, `implicit_source_unverified:Hellscape…` |
| seed 2 `c165f2b8…` | PoB crash `Unknown configuration option: brandAttachedToEnemy` |
| seed 3 `1c3292f6…` | Gloves 5 gems / 4 sockets; `applied_supports` differs при replay; `tree_budget` |

Производящий код и вердикт:
- **Нет метрик у scratch**: `design-generate.mjs:688` (`if (budget.left() >= 2)` — encounter-анализ boss/rare запускается только если остались калькуляции). Scratch получил `cap 89, used 89`: бюджет полностью съеден поиском, на хвост (финальный прогон + 2 encounter) ничего не осталось, у seed для этого есть `SEED_TAIL_CALCS=4` (`design-generate.mjs:741`), у scratch (`JOB_MIN_CALCS.scratch = 0`, строка 742) резерва нет. Дефект генератора, не билда. Следствие: `hardFilters` не может судить о `weakest_max_hit`, прототип не попадает в scoreboard-метрики.
- `resources` fail: `design-state.mjs:41` (требует `ManaUnreserved>=ManaCost && sustain>=0`). Под моделью E2 (pob Speed 2.79 → scale 0.72) net ≈ −1.5/с по моим расчётам по baseline-XML; в самом E2 gate всё ещё `resources` fail (sustain −27.2). Scratch при этом сам фиксирует `conditions` (`design-generate.mjs:511`, `manaCondition`) — то есть генератор считает дефицит маны *условием*, а gate — *жёстким отказом* (рассогласование политик).
- seed 2: `design-seed.mjs:91-101` (`neutralConfig`): ключ из конфигурации автора, которого нет в `defaults`, числовой → сбрасывается в `0`; воркер (`pob-worker.lua:82`) бросает assert `Unknown configuration option`. Ключ `brandAttachedToEnemy` отсутствует в PoB 2.68.1 (в `ConfigOptions.lua` — `BrandsAttachedToEnemy`) — устаревший ключ автора (3.29-экспорт). **Ложный/техдефект генератора.** Фикс: пропускать ключи, которых нет в `varControls` (или сверять с известным списком опций из `defaults` + списка PoB), и ловить ошибку одного seed без потери всех калькуляций.
- seed 1/3: `tree_budget` (F2), структурные отказы предметов — см. guardian; Helmet с `EinharMasterFlatArmour2_` (Beastcraft-мод) классифицирован как `natural_affix:prefix` → вероятно ложный отказ (мастер-мод/бестиарий не должен считаться «природным» префиксом).

Фикс: (a) резерв `SEED_TAIL_CALCS` и для scratch (или `JOB_MIN_CALCS.scratch`) — тест: scratch с бюджетом N имеет `metrics.boss_dps != null`; (b) `neutralConfig` отбрасывает неизвестные ключи — тест на ключе `brandAttachedToEnemy`.

## Задача hiero-holy-flame-totem (Holy Flame Totem, Hierophant; mandatory mana_sustained; min weakest_max_hit 5000)

Коды: scratch blueprint error, `mandatory_mana_sustained`, `minimum_weakest_max_hit`, `export_not_verified`, `socket_class_capacity`, `unparsed_item_mods`, `delivery_gate_unconfirmed`.

| Прототип | Деталь |
|---|---|
| scratch | `blueprint: …source…` (ложный: тот же источник `request`) |
| seed 1 `70b12a8a…` | DPS 1.28M, weakest max hit 17 605 (≥5000 ✓), mana −399.2 → `mandatory_mana_sustained`; `tree_budget`, `socket_class_capacity`, 13 unparsed |
| seed 2 `57afa646…` | **Weakest max hit 2 475 < 5000** — честный отказ: Life 1786, EHP 4 782, DPS 10 102; плюс mana −190 |
| seed 3 `1bcaf7bc…` | DPS 884k, max hit 10 229 ✓, mana −102; `item_structural_failure`, `socket_class_capacity` |

Эмпирика (расчёт `resourceModel` из текущего `analysis-core.mjs` по baseline-XML): под моделью E2 mana net становится **+35.7 (seed 1), +8.7 (seed 2), +131.4 (seed 3)** (Holy Flame Totem 11–15 размещений/с против допущенных 2/с). Т.е. `mandatory_mana_sustained` в baseline — **ложный отказ старой модели, E2 его снимает**. Остаются: scratch blueprint, `tree_budget` (seed 1), структура предметов/сокетов (seed 1, 3), `minimum_weakest_max_hit` (seed 2, честный).
Код: `design-blueprint.mjs:420,435` (scratch); mana — `analysis-core.mjs:44-60` / `design-blueprint.mjs` mandatory-фильтр; max hit — `hardFilters` (minimum_requirements).
Вывод: после F1 и F2 seed 1 (DPS 1.28M, max hit 17.6k) вероятно доходит до `passed` при условии, что `socket_class_capacity` окажется артефактом (проверить).

## Задача saboteur-explosive-trap (Explosive Trap, Saboteur; budget 300 chaos)

Коды: `budget_not_verified`, `complete_budget_unconfirmed`, `delivery_gate_unconfirmed`, `cannot_pay_cost` (seed 3), `export_not_verified` (+`tree_budget`/`item_structural_failure`), `unparsed_item_mods`.

| Прототип | Деталь |
|---|---|
| scratch | `budget_not_verified`: `selection.base` exact 89.6c + estimated 532.8c (диапазон 180–885c), `binding 622c`, `over_budget_base: true`, `fits_high_estimate: false` против 300c. Gate падает только по `resources` (sustain −8.3 в baseline; по модели E2 сейчас **+104.8**, т.е. снято) |
| seed 1 | DPS 4.2M; оценка 1603c (469–12 432c), `tree_budget` 119/118, 3 unparsed |
| seed 2 | `cannot_pay_cost unreserved 7 < cost 49` (честный: аура съела ману), `item_structural_failure` ×3 |
| seed 3 | not_evaluated: `budget share 8 below the seed minimum of 9` |

Производящий код:
- `design-generate.mjs:1010-1015`: отказ, если `over_budget_base`, есть required unknown или `!fits_high_estimate`. Это **честный отказ по нынешней модели цен**: девять generic rare по ~50c. Но он выбрасывает единственный вариант без попытки «раздеть» (trim) до бюджета — `selectInBudget` возвращает `over_budget_base`, т.е. даже базового набора (required) не хватает.
- `design-generate.mjs:1068` (`complete_budget_unconfirmed`) и `price-ledger.mjs:46-47,69`: у `quoteKit` нет `data.quotes` для rare-вариантов → `variant_quote_missing` у каждого предмета → `ledger.status='unconfirmed'` **всегда**, даже для бюджета, который прошёл бы. Это **ложный (структурный) отказ**: complete-budget верификация для генерируемых rares недостижима по построению (нужны `price_evidence.scope:'delivered_variant'`, подтверждённая `availability`). Любая бюджетная задача с rares получит `complete_budget_unconfirmed`.
- `budget share 8 below 9`: `design-generate.mjs:759` — минимальные 9 калькуляций, хвост бюджета заканчивается; seed 3 не оценён. Побочный эффект распределения бюджета (scratch 82 из 160).

Фикс: ввести явный статус `estimated_within_budget` (не certified, но доставляемый прототип с датой и диапазоном), а `complete_budget_unconfirmed` — предупреждение, не отказ. Либо: котировать rares как `cost_class:'estimated'` с `availability:'unconfirmed'` и не блокировать `eligible`. Тест: запрос с бюджетом 1000c → статус `passed`+`certified:false`+`budget.status:'estimated'`.

## Задача champion-open-skill (скилл не задан; avoid minion/totem/trap/mine; min life 4000)

Коды: scratch `blueprint: … source …` ×2, seeds `not_evaluated: budget share 6 below the seed minimum of 9`, остановка `no_progress_limit` (80/160 калькуляций).

Почему не выжил ни один скилл:
- Кандидатов только два: **Boneshatter** и **Bladeblast** (`candidates` → 2 скилла × (scratch + 3 seed) = 8 заданий).
- Оба scratch-задания бросают `blueprint: … source …` (минимальное требование `life` → `source:'request'`, `design-blueprint.mjs:435`). Исключение после траты калькуляций; `budget_share: null` в отчёте → расход не виден.
- Seed-задания получают долю 6–7 (< `SEED_MIN_CALCS=9`) → `not_evaluated`. Причина: `design-generate.mjs:933` делит остаток по весам scratch 4 : seed 1; при остатке ~80 на 14 весов seed получает ~6. Scratch-ошибки не вернули бюджет (учёт «batch reservations retained on interruption»).
- `no_progress_limit=8` (`design-generate.mjs:960/1080`, `architectureProgress`) считает ошибки/not_evaluated как «нет прогресса» и обрывает поиск на 80/160 — оставшиеся 80 калькуляций не использованы.

Даже после исправления валидатора оба scratch-XML (я их прогнал) имели бы **честные отказы**:
- `boneshatter--champion`: `requirements` fail — «You do not meet the Intelligence requirement of Anger»; resources −45.3; Life 5659, CombinedDPS 74k. Генератор поставил Anger (Int-гем) на Duelist без Int.
- `bladeblast--champion`: `mechanic_skill_source_required` — «Blade Blast needs Lingering Blade: no skill group creates Lingering Blade» (источники: Bladefall, Ethereal Knives…); `requirements` fail (Intelligence у Imbued Wand); resources −92.9; DPS 1.2M — **завышен** (PoB множит на Config-счётчик Lingering Blade независимо от наличия источника).
Вердикт: F1 ложный отказ, второй слой — настоящие дефекты построения (атрибуты, источник скилла). Скилл Bladeblast требует спец-кита; Boneshatter — исправим выбором `requirements`-совместимых гемов.

Фикс: (1) F1; (2) при `error` задания возвращать неизрасходованную долю в пул; (3) `no_progress_limit` не должен считать `error`/`not_evaluated` за «прогресс 0» до исчерпания пула; (4) `requirements` repair: при `unmet_requirements` убирать Int-ауры/менять гем, а не отбрасывать прототип (`requirements_unmet`, `design-blueprint.mjs:361`).

---

## E2 (`scoreboard-e2-20261126`, не завершён)

Готовы: jugg-ground-slam, necro-srs, slayer-cyclone — passed; **elem-fireball, deadeye-barrage — no_prototype (регресс относительно baseline)**; guardian-skeletons, occultist-essence-drain — тот же набор кодов, что в baseline.
- elem-fireball: scratch отклонён только gate `resources` (sustain −28.4, ManaUnreserved 618 ≥ cost 42); baseline был +68.7 (старая модель). seed 1: PoB crash (`Unknown configuration option: u`, обрезка имени ключа), seed 2: `physical_socket_capacity`; seed 3: `Change error: Set titles must be printable ASCII, 1-100 characters` (новая ошибка в E2).
- deadeye-barrage: scratch gate `resources` (−17.9) + `items: unknown`; seed 1 `duplicate_enlighten`, `tree_budget`, `item_structural_failure`, `physical_socket_capacity`; seed 3 снова `Set titles must be printable ASCII`.
- Причина регресса: новая модель маны (use rate ≤ 2/с, учёт leech/on-hit) делает у scratch sustain отрицательным; ремонт маны в scratch (`design-generate.mjs:511`, `repairManaFromCorpus`) рассчитан на старую метрику или не доходит до цели, а gate (`design-state.mjs:41`) требует ≥ 0 безусловно.
- `Set titles must be printable ASCII`: имя набора (title) seed генерируется из недопустимого символа (кириллица/«→» из `to-3_30`-имени автора/ссылки) — проверить место формирования `title` в seed-заданиях (`evaluateSeeded` / `design-seed.mjs`); нарушает инвариант ASCII-имён.

---

## Ранжированный список исправлений (по числу разблокируемых задач)

| # | Исправление | Где | Задачи | Тип отказа | Тест |
|---|---|---|---|---|---|
| F1 | Разрешить `source:'request'` (или выдавать `interpretation`) в критериях blueprint | `design-blueprint.mjs:420` / `435-437` | guardian, hiero, champion (+ любая задача с mandatory/minimum) | ложный | `validateBlueprint(buildBlueprint(request{minimum_requirements,mandatory}))` не бросает |
| F2 | Подрезать дерево seed до `passive_available` запроса (удаление наименее ценных листьев) до финального прогона | `design-generate.mjs` `evaluateSeeded` (после загрузки seed, ~758) / инструмент tree-edit | guardian, occultist, hiero, saboteur (+ fireball, deadeye в E2) = **5–7** | настоящий дефект генератора (дерево автора на 119–121 > 118) | seed с 121 очками → `checks.tree.status='pass'`, used ≤ 118 |
| F3 | Gate `resources`: падать только при `ManaUnreserved < ManaCost` или при `mandatory.mana_sustained`/`no_mana_flask`; иначе — warning + `conditions` | `design-state.mjs:41`, согласовать с `manaCondition` (`design-generate.mjs:511`) | elem, deadeye, occultist scratch (E2); saboteur/hiero scratch | политика; сейчас жёстче запроса | scratch c sustain −20 без mandatory → `eligible` |
| F4 | Seed: пропускать неизвестные ключи конфигурации; ловить ошибку PoB одного seed; чинить ASCII-title | `design-seed.mjs:91-101`, `pob-worker.lua:82`, место формирования title | occultist (seed 2), fireball, deadeye (E2) | техдефект | `neutralConfig({brandAttachedToEnemy:3},{} ,[])` не возвращает ключ; title с `→` санитизируется |
| F5 | Резерв хвоста (`SEED_TAIL_CALCS`) для scratch; вернуть долю при `error`; `no_progress_limit` не считать `error` | `design-generate.mjs:741-742,688,933,960,1080` | occultist (нет DPS), champion, saboteur (seed 3) | генератор | scratch всегда имеет `boss_dps`; доля при error возвращается |
| F6 | Seed: снимать резервные utility-группы, пока `ManaUnreserved ≥ ManaCost` и ≥ 0 | `design-generate.mjs` `evaluateSeeded` (kit/utility split, ~800) | guardian (2 seeds), saboteur seed 2 | честный отказ → генератор должен решать иначе | seed с unreserved −540 → после ремонта ≥ cost |
| F7 | Бюджет: статус `estimated_within_budget`, `complete_budget_unconfirmed` — предупреждение для rares без котировок | `design-generate.mjs:1010-1015,1068`, `price-ledger.mjs:46-47,69` | saboteur | политика/ложный отказ | запрос 1000c → `passed`, `certified:false` |
| F8 | Scratch `requirements`/skill source: ремонт (убрать Int-гем, добавить Lingering Blade source / отклонить скилл заранее) | `design-blueprint.mjs:361`, `mechanic-validate.mjs:250` | champion | настоящий дефект | boneshatter без `Anger` для Duelist |
| F9 | Аудит `acquisition`-проверки: beastcraft (`EinharMaster*`) не считать natural-префиксом; 4-префиксная палочка (неоднозначный маппинг) | `design-acquisition.mjs:32-39,63-73` | guardian, occultist, hiero, deadeye | вероятно частично ложный | unit: предмет с Einhar-модом не даёт `too_many_prefixes` |
| F10 | `socketGroupIssues` использовать только для scratch; для seed — физические сокеты (`physical-sockets.mjs`) | `design-sockets.mjs:19` | guardian, occultist, hiero | вероятно частично ложный | seed с двумя группами по 3+2 в шлеме |
| F11 | Воспроизвести/обойти `ItemsTab.lua:2215` при `replace_items` с сокетами seed `82a77c0d…` | `design-sockets.mjs` `socketedItemText` + воркер | guardian (лучший seed) | техдефект, не расследован | `pob run` с `changes.replace_items` на seed-XML |

Неразрешённое (нужна проверка до фикса): причина `ItemsTab.lua:2215`; ложная ли `socket_class_capacity` у seed (миграция 3.29→3.30 vs реальное превышение); ложна ли `too_many_prefixes` у Convening Wand; приведёт ли F1 к `passed` у guardian (минион-DPS в `hardFilters`).

Порядок работ для максимального эффекта: F1 → F2 → F3 → F5 → F4 → F6 → F7; F9–F11 — после аудита.
