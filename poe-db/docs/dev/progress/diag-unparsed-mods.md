# Диагностика `unparsed_item_mods` (scoreboard baseline + e2, 2026-11-26)

Только чтение: код, данные и `builds/` не менялись. Источник: `research/lab/benchmarks/scoreboard-baseline-20261126` и `scoreboard-e2-20261126`.
Метод: `pob run <xml> --scenario sustained` по всем 145 XML обоих прогонов (generation/prototypes, bases, refinement-*/packages и search, `prototype.xml`), читал `unparsed_item_modifiers`, слоты сопоставлял с `equipped_items`.
Строки `Flask N` / `Used when …` исключены (как `kitUnparsed`, `design-state.mjs:10`).

## Главный вывод

**Генератор не порождает ни одной нераспознанной строки.** Из 145 XML нераспознанные моды есть ровно в 37 (21 baseline + 16 e2), и все 37 — это `*--seed.xml` / `--source-N--seed.xml`, то есть предметы реального билда из корпуса, скопированные как есть (`origin: corpus_seed`).

- Kit-прототипы (`itemKit`, `design-kit.mjs:181`), `bases/*`, `prototype.xml`, `refinement-*/packages`, `refinement-*/search`: 0 нераспознанных строк в 108 XML.
- Тексты PoB не парсит по-настоящему: для большинства строк нет ни паттерна в `vendor/pob/src/Modules/ModParser.lua`, ни моделирования. Это не ошибка шаблона текста у нас, а ограничение PoB 2.68.1 плюс политическая ошибка в том, как seed-прототипы это оценивают.
- Код уже задумывал обратное: `design-generate.mjs:698` снимает `unparsed_item_mods` для `authorItems` («моды автора, а не ошибка kit»), и `evaluateSeeded` передаёт `authorItems: true` (`:788`). Но фильтр отменяется позже (причина 1).

## Таблица: паттерн → счёт → код → причина → фикс

Счёт — строки в 37 XML (`n` строк с повторами по прототипам); «задач» — из 7 задач, где появляется.

| # | Паттерн (примеры) | Счёт | Где образуется | Корневая причина | Предложенный фикс |
|---|---|---|---|---|---|
| 1 | Любая строка из 37 seed-XML → код `unparsed_item_mods` в `failures` | 37 прототипов из 37 | `design-metrics.mjs:29` (`unparsed_item_mods` считается всегда), `design-blueprint.mjs:367`, перепроверки `design-generate.mjs:950`, `:1034`, `:1071` | **Политика отменяет сама себя.** `finishPrototype` убирает код (`:698`), затем `checkedEvaluate` (`:950`) заново вызывает `B.hardFilters(result.metrics)` и добавляет его обратно, т.к. `metrics.unparsed_item_mods > 0`. Так же на `:1071` и в refinement `:1034` | См. фикс A |
| 2 | Тот же набор → `delivery_gate_unconfirmed` с `failed_checks:["items"]` | 21+16 | `design-state.mjs:39` (`c.items.status='fail'` при любой нераспознанной строке) → `deliveryGate` (`build-feasibility.mjs`) | Проверка `items` не знает об авторских предметах seed, поэтому деливери-гейт закрыт и сертификации нет | См. фикс B |
| 3 | Строки flask-модов: `Gain 3/2/1 Charge(s) when you are Hit by an Enemy` (17), `Gains no Charges during Effect` (8), `Consecrated Ground … Tripled Radius`, `Grants a random Divination Buff`, `Recharges 5 Charges when you Consume an Ignited corpse`, `Writhing Worms…`, `Taunts nearby Enemies on use`, `Knocks Back…`, `75% chance to cause Enemies to Flee on use` | 81 строк (самый частый класс); Magic-флаконы автора (Flagellant's/Masochist's/Alchemist's/Practitioner's…) и уникальные (Bottled Faith, Lion's Roar, The Writhing Jar, Wine of the Prophet, Cinderswallow Urn) | Не наш код: `evaluateSeeded` → `file = seed.xml` (`design-generate.mjs:746`), корпус `corpus.mjs` / `design-seed.mjs:seedsFor` | Моды PoB не моделирует (`ModParser.lua` не содержит `no charges during`, `charges when you are hit`; в `Data/Uniques/flask.lua` они есть как текст). Влияние на расчёт нулевое (заряды не моделируются), строка лишь отмечена как нераспознанная | Фикс A (по сути не блокировать). Опционально фикс C: в `kitUnparsed` отнести класс «flask charge economy» к информационным |
| 4 | On-hit статусы и прочее на редких предметах автора: `Unnerve`, `Intimidate`, `Maim on Hit`, `Withered … expires slower`, `Ignites you inflict spread`, `Fortify`, `gain a Frenzy/Endurance Charge every N seconds`, `Spells Triggered this way have 150% more Cost` (Wand), `Spend Energy Shield before Mana for Costs of Socketed Skills`, `Ignore Stuns while Casting`, `50% of Damage … cannot be Reflected`, `Withered`… | 77 строк | то же (корпус) | Реальные моды, которые PoB 2.68.1 не парсит (рядом: `ModParser.lua` содержит похожие формулировки только частично, напр. `Ignore Stuns while using Socketed Attack Skills` распознаётся, `Ignore Stuns while Casting` нет). PoB-числа — нижняя граница | Фикс A + сохранить список в метриках как `author_unparsed_item_modifiers` и в отчёте «PoB-числа — нижняя граница» |
| 5 | `Minions have 3/4/5/7% chance to Taunt/Blind/Hinder … on Hit` на `Ghastly Eye Jewel` (necro-srs) | 30 строк | корпус (seed jewels) | Реальные моды Ghastly Eye; в PoB нет разбора `chance to Taunt on Hit` для миньонов (`Taunt` найден только в уникальных) | Фикс A |
| 6 | Уникальные механики: `Headhunter` (`When you Kill a Rare monster, you gain its Modifiers…`, `…Damage with Hits against Rare monsters`), `Mageblood` (`Magic Utility Flask Effects cannot be removed`, `…cannot be Used`), `Nimis` (`Projectiles are fired in random directions`, `Return to you`), `Kalandra's Touch` (`Reflects opposite Ring`), `Anathema`, `Watcher's Eye`, `Ryslatha's Coil`, `Sunblast`, `Aul's Uprising`, `Badge of the Brotherhood`, Foulborn-кластеры (`Passives granting Fire/Cold Resistance … in Radius`, `also grant an equal chance to gain … on Kill`) | 29 строк | корпус | Не поддержано PoB (флаги Wiki «reference_only» тоже не доказывают наличие). Это самая «ценная» потеря: у такого seed часть силы просто не посчитана | Фикс A; предупреждение в отчёте для задач с Headhunter/Mageblood |
| 7 | Нестатовые строки: `Item sells for much more to vendors` (4), `Can have up to 3 Crafted Modifiers` (3), `Has no Blue Sockets` / `Has 1 White Socket`, `Passage` (4 задачи, Thread of Hope / Impossible Escape), `(5-10)% increased Experience Gain of Gems`, `Gore Footprints`, `Mercury Footprints`, `Thaumaturgical Lure`, `Quantity of Fish Caught`, `Glows while…`, `+2 aoe placeholder ^` | 40 строк | корпус; `Can have up to 3 Crafted Modifiers` ещё и валидируется в `item-builder.mjs:250` | Строки без числового эффекта (или это текст-заглушка автора). `aoe placeholder` — мусор в XML автора, не в нашей БД | Фикс C (белый список), он закрывает ~15% строк, но только **1 из 37** прототипов чистым: этого мало |
| 8 | Диапазон без значения: `(10-20)% chance to gain a Power Charge when you Cast a Curse Spell`, `(10-11)% chance to Fortify`, `(5-10)% increased Experience Gain` | 3 строки | корпус (XML автора без `{range:}` обработки) | В тексте остался шаблон диапазона, PoB не разворачивает. Скорее артефакт импорта корпуса | Без фикса; учитывается фиксом A |

Слоты по числу различных (задача, слот, строка) в json-отчётах прогонов: Belt 13, Body Armour 9, Weapon 1 9, Ring 2 6, Gloves 6, Amulet 5, Ring 1 4, кластерные/обычные Jewel около 15, Helmet 2; Flask 1–5 — 36 строк вне `Used when`.

Дополнение (смежная, **не** `unparsed`): в тех же seed-XML `export_not_verified` / `item_structural_failure` происходит из `build-feasibility.mjs:29` — `too_many_prefixes`, `not_in_base_pool:…`, `mod_above_item_level`, `affix_group_conflict` (скоп «авторские предметы не проходят нашу структурную проверку»). Это отдельная причина отказа seed-прототипов; решать отдельным заданием.

## Предложенные исправления (минимальные)

**A. Не считать авторские нераспознанные моды отказом для seed (главное).**
- `design-metrics.mjs:29`: ввести `author_items` в `summarise(final, boss, rare, gem, groups, {authorItems})` — писать `unparsed_item_mods` только для не-авторских строк (или 0) и отдельно `author_unparsed_item_mods: kitUnparsed(...).length`.
- Передать флаг из трёх вызовов: `design-generate.mjs:693` (`finishPrototype` уже знает `authorItems`), `:1033` (refinement: `r.origin === 'corpus_seed'`), и кэш-путь `:950` (он перепроверяет `result.metrics`, поэтому достаточно, что `metrics` уже без кода). Тогда `:698` перестаёт быть нужным или остаётся как защита.
- Лучше «дельта вместо отмены»: считать нераспознанные строки, которых не было у seed до замен (как `design-search.mjs:272-273` — `beforeUnparsed`). Тогда поломка из-за *наших* замен предмета по-прежнему ловится.
- Тест: `test/design.test.mjs:98-100` — добавить `hardFilters({dps:1, mana_unreserved:..., unparsed_item_mods:0, author_unparsed_item_mods:5}, req)` → `[]`; отдельный `summarise` с `authorItems` → `unparsed_item_mods===0`, `author_unparsed_item_mods>0`.

**B. Проверка `items` в состоянии.**
- `design-state.mjs:39`: если `context.authorItems` (или флаг в `run`), ставить `status:'pass'` с `author_unparsed: n` (или `warn`, если гейт считает `warn` допустимым — проверить `REQUIRED_DELIVERY_CHECKS` и `deliveryGate` в `build-feasibility.mjs`, где `unknown` строится из статусов не `pass/not_applicable/fail`).
- Тест: `test/design-checkpoint.test.mjs` — `evidenceChecks` с авторскими нераспознанными → `items.status !== 'fail'`; для kit-предмета остаётся `fail`.

**C. Белый список нестатовых строк в `kitUnparsed`.**
- `design-state.mjs:10`: расширить фильтр до `Used when` + `^Item sells for`, `^Can have up to \d+ Crafted Modifiers`, `^Has (no )?\d* ?(Red|Green|Blue|White) Sockets?`, `^Passage$`, `Footprints$`, `(Fish|Fishing|Unique Fish|Lure)`, `Experience Gain of Gems`. Только после A, поскольку сам по себе C освобождает 1 из 37 XML.
- Тест: `test/design.test.mjs` — `kitUnparsed([{slot:'Weapon 2',line:'Item sells for much more to vendors'}]) → []`, а `{slot:'Ring 1',line:'Reflects opposite Ring'}` остаётся.

**D. Локальный поиск не должен выбрасывать любой ход seed.**
- `design-local-search.mjs:66-67`: `kitUnparsed(run.unparsed_item_modifiers).length` считает все строки, включая авторские; для seed-родителя это «отклонить любой потомок» (в baseline refinement шёл от scratch, поэтому не проявилось, но после фикса A проявится). Брать дельту относительно корня (`new Set` по `slot|line`, как `item-builder.mjs:347-348`).
- Тест: `test/local-packages.test.mjs` — родитель с 2 авторскими строками, потомок с тем же набором → ход допустим; с новой строкой → `rejected_before_finalize`.

## Приоритеты

1. **A (+B)**: seed-ветка не должна падать на авторских нераспознанных модах, а гейт `items` — закрывать её. Именно это заявлено в коде, но не работает.
2. **D**: сразу вместе с A, иначе refinement seed-кандидатов останется пустым.
3. **C**: дешёвая гигиена, но один сам по себе почти ничего не даёт (1 из 37 XML).
4. Отчёт: помечать `author_unparsed_item_modifiers` в результате («PoB-числа — нижняя граница»), особенно для Headhunter/Mageblood/Nimis (строка 6).
5. Помнить: после A seed-прототипы всё ещё чаще падают по другим причинам (`export_not_verified`/`item_structural_failure`, `cannot_pay_cost`, `mandatory_mana_sustained`, `tree_budget`). Из 37 XML только один прототип (`jugg-ground-slam`, source-3; он есть в обоих прогонах) отклонён *исключительно* из-за `unparsed_item_mods`+`items`-гейта; остальные после A всё равно не пройдут. Поэтому ожидаемый выигрыш A на scoreboard — порядка одной задачи (jugg-ground-slam), а не пяти.

## Воспроизведение

`node poe-db/scripts/agent.mjs pob run <seed.xml> --scenario sustained --out <file>`, поле `unparsed_item_modifiers`. Список строк и отнесение к предметам собраны по 145 XML двух прогонов; полный набор (line, slot, item) — в рабочей папке сессии.
