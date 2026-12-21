# Легальность предметов, волна 1 → A (09.12.2026)

Исполнитель волны 1, сессия A «Легальность, остаток». Коммитов нет, git index не трогался, сеть не использовалась, PoB не запускался. Gates, denominators и политика сертификации не менялись.

## Итог

- По тем же 85 rare (активный набор) статусы изменились с 55/23/7/0 на **57/21/7/0** (pass/unknown/unavailable_in_league/fail). Оба каталога дают одинаковый результат. Ложных pass нет. Переходов из pass в другой статус нет.
- Задачи 1–5 сделаны. Задача 6 оставлена честным unknown с отдельными причинами, список для сверки по патчноутам — ниже.
- Целевые тесты зелёные: `item-appraise` 23 (8 новых), `item-legality` 11 (3 новых); `design-acquisition`, `feasibility-budget`, `feasibility-pob`, `rare-replacement`, `rare-craft-price` — 43/43.

## Что сделано

1. **Все item sets** (`item-legality-report.mjs`). Новая функция `itemSetInventory(xml)` разбирает все `ItemSet` и проверяет rare неактивных наборов. Rare, который уже есть в активном наборе (тот же id или тот же текст), второй раз не считается. Rare вне всех наборов (unreferenced) проверяются отдельно. `summarizeInactiveSets` считает статусы и классы причин. `item legality` выдаёт блок `item_sets`, а в `--view full` — строки по наборам у каждой задачи.
   **Вердикт по активному набору не меняется.** Причина: PoB, replay и delivery gate считают только активный набор (`readBuild` → `activeItemSet`). Неактивный набор — остаток авторского seed; на расчёт и на доставку он не влияет. Если бы такой набор влиял на gate, задача стала бы invalid из-за предмета, которого в расчёте нет. Но его видит пользователь, который переключит набор, поэтому он учитывается отдельно, и его чистит генератор (запрос B ниже).
2. **Проверка `legalizeBuildItems`** (задача 2; офлайн, чистая функция на 10 прототипах табло). В активном наборе legacy-кольца закрыты все: champion Ring 1 и Ring 2, jugg Ring 1, guardian Ring 2 переписаны в `(13-19)`. У deadeye Helmet и slayer Ring 1 недоступный implicit снят. **Не закрыто:**
   - `replace_items` (`pob-worker.lua`) ставит новый предмет только в слот активного набора. Неактивные наборы и старая копия предмета в `<Items>` остаются: 8 unavailable в 27 неактивных наборах, 4 unavailable среди unreferenced;
   - Ornate Quiver (unique_only) текстом не легализуется. Он уходит в PoB-gated замену;
   - источник legacy-текста — авторские seed XML корпуса (например, `bladeblast--champion--seed.xml`: PoB `Crafted: true` кольца со старым диапазоном). `design-kit` и `item-builder` дают легальный `+16%`, их это не касается.
3. **Решатель merged lines с гибридами** (`solveSums` в `item-appraise.mjs`). Заменяет прежний парный решатель. Несопоставленная natural-строка решается вместе со всеми строками, которых может коснуться мод-кандидат. Это другие несопоставленные строки и строки, уже сопоставленные natural-модом, если их может забрать гибрид (тогда этот мод высвобождается). Правила:
   - каждая строка получает 1–3 вклада, и сумма их диапазонов должна содержать её значение;
   - у мода все строки должны лечь на строки с тем же шаблоном;
   - группы не пересекаются, лимит prefix/suffix соблюдается;
   - crafted и fractured строки не трогаются;
   - замыкание — не больше 8 строк, поиск — не больше 20 000 узлов.

   Источники модов — natural pool базы и veiled-моды этого класса. Результат — доказательство существования легальной группировки, а не точная группировка автора (как и в шаге 2). Примеры: лук deadeye — «278% increased Physical Damage» = phys% + гибрид phys%/accuracy, вторая строка гибрида — «+207 to Accuracy Rating»; доспех occultist — ES% + гибрид ES%/stun; доспех slayer — Life + гибрид ES/Life.
4. **Масштаб магнитуды** (данные, не догадка):
   - строки «N% increased [Explicit|Implicit] [tags] Modifier magnitudes», «effect of Suffixes/Prefixes» и «… are doubled» разбираются по шаблонам pinned PoB `Classes/Item.lua`. Так читаются Simplex Amulet (×2 на все explicit), Heist (+8% на моды с тегом `defences` / `physical`) и «Explicit Physical and Chaos Damage»;
   - catalyst: PoB `Catalyst:`/`CatalystQuality:` и игровая строка `Quality (X Modifiers)`; теги — как `catalystTags` в Item.lua, качество по умолчанию 20;
   - фактор считается как в PoB: сначала catalyst, затем прибавляются магнитуды. Какие числа строки масштабируются, берётся из `Data/ModScalability.lua`, ключи с подставленными константами — как в `findScalableLine`. Для шаблона без записи масштаб не применяется: строка остаётся unknown, ничего не угадывается. Границы округляются floor/ceil, чтобы покрыть обе конвенции (игра floor для catalyst, PoB округляет);
   - лимит аффиксов меняется по сопоставленному implicit (`local_maximum_prefixes/suffixes_allowed_+`, у Simplex 1P/2S), в `summary.affixes.capacity` ставится `modified_by_implicit`.

   Источник самой строки-масштаба судится отдельно: Simplex — base implicit, Heist — unknown.
5. **Enchant без `{enchant}`.** Если несопоставленная строка в explicit-блоке точно равна Labyrinth enchant из пула класса этого предмета, а другого enchant у предмета нет, она читается как enchant: `labyrinth_enchant`, `unmarked: true`, предупреждение `enchant_line_without_marker`. Не больше одной строки.
   **Привязка Lab enchant к классу.** Lab enchant доступен, только если его вес RePoE 3.30.0.4 на тегах базы > 0. Если вес > 0 только у других классов — `unavailable_in_league` (`labyrinth_enchant_wrong_item_class`). Если вес 0 везде (174 мода, например старые варианты Infernal Cry) — unknown (`labyrinth_enchant_zero_weight_3_30`), потому что без патчноутов удаление не датировано.
   **На замере:** у Legion Boots (guardian) строка «10% … if you haven't been Hit Recently» в итоге объяснена veiled-гибридом, а не enchant. Обе версии легальны, решатель берёт первую найденную.
6. **Новые источники в `item-legality.mjs`:**
   - `veiled` — unveiled-мод с весом > 0 на тегах. Доказательство: в 3.30.0b hotfix есть Veiled Chaos, craft-lab rules `veiled.*`;
   - `talisman_enchant` — unknown, `enchant_source_unverified_3_30:talisman_enchant`;
   - enchant со статусом `unavailable_in_league` теперь попадает в `unavailable`.
7. **Fallback вне пула** сначала пробует моды с доказанным источником на этом предмете: essence своего класса, fossil на своих тегах, veiled. Без этого «+116 to Dexterity» на Simplex уходил в gloves-only `Dexterity10` и получал ложный `mod_above_item_level`, который при однозначной группировке стал бы structural fail.

## Файлы

- изменены: `scripts/item-appraise.mjs`, `scripts/item-legality.mjs`, `scripts/item-legality-report.mjs`, `test/item-appraise.test.mjs`, `test/item-legality.test.mjs`;
- `scripts/build-feasibility.mjs` не менялся (вердикт активного набора сохранён намеренно);
- private: `research/lab/wave1-20261209/legality-forecast.json` (прогноз до замера), `legality-measured.json`, `item-legality-*-after.json`, `item-legality-scoreboard-before.json`, `legality-per-item-{before,after}.json`.

## Тесты

`node --check` четырёх скриптов. Целевые: `item-appraise` 23/23, `item-legality` 11/11, `design-acquisition` + `feasibility-budget` + `feasibility-pob` + `rare-replacement` + `rare-craft-price` 43/43. Новые проверки:
- разбор магнитуды и фактор по тегам и типу;
- ModScalability;
- Simplex ×2 и лимит 1P/2S (без строки магнитуды то же значение unknown);
- catalyst есть / нет / игровой формат;
- гибрид + одиночный мод с Heist ×1.08;
- veiled-гибрид;
- Lab enchant: unmarked, marked, чужой класс;
- Talisman enchant;
- veiled только на своём классе;
- инвентарь наборов: неактивный, unreferenced, смена активного;
- активный вердикт не видит неактивный набор.

Полный `node --test` — за координатором.

## Прогноз против факта

| | pass | unknown | unavailable | fail |
|---|---|---|---|---|
| до (HEAD fd25dfb) | 55 | 23 | 7 | 0 |
| прогноз | 56–58 | 20–22 | 7–8 | 0 |
| **факт (оба каталога)** | **57** | **21** | **7** | **0** |

Прогноз писался, когда состояние «до» по предметам уже было видно; прогон «после» ещё не делался.

- Unknown → pass — 2 перехода, оба проверены по источникам строк:
  - guardian-skeletons Boots: «27% MS / 10% MS if not Hit Recently» = `JunMasterVeiledMovementVelocityAndMovementVelocityIfNotHitRecently` (unveiled, boots 1500, 25–30 / 10–12). Остальные строки — natural pool, crafted Jun-крафт, Eldritch на предмете с флагами;
  - deadeye-barrage Boots: «30% / 12%» — тот же гибрид, строка 30% перегруппирована из `MovementVelocity5`. «Has 1 Abyssal Socket» — fossil (fractured). Лимит 3P/3S соблюдён.
- `merged_or_out_of_range` (items): 14 → 9 (прогноз 7–10). `structural_grouping_unknown` 16 → 11. `unmatched_enchant` 1 → 0: jugg Amulet теперь `talisman_enchant`.
- Ожидалось и подтвердилось: slayer Amulet остаётся unknown. Simplex ×2 объясняет «+116 Dex» (essence) и «2% per 15 Dex» (Redeemer), но «26% increased Dexterity» вне диапазона даже ×2. Предметы с Heist / Harvest alt quality остаются unknown только из-за enchant: у occultist Body Armour теперь единственная причина — Heist.
- Неактивные наборы: прогноз «≥ 2 задачи, ≥ 3 unavailable» — факт 3 задачи (guardian 23 неактивных набора, hiero 1, jugg 2), 105 rare: 75/19/8/3. Unreferenced — 77 rare: 46/22/4/5. Статус задач по активному набору не изменился (fail 5, unknown 3, pass 2).

Оставшиеся 9 строк `merged_or_out_of_range`, где ни решатель, ни масштаб не находят источника:
- «+42% to Chaos Resistance» на deadeye Ring 1 и slayer Ring 1 — ровно 35 × 1.2, похоже на Prismatic catalyst, но в тексте импортированного предмета качества нет;
- «+62/+69 to Dexterity» на кольцах и поясе slayer;
- «26% increased Dexterity» (Simplex);
- «10% increased Light Radius» при «13% Global Accuracy»;
- «10 to 13 Added Spell Chaos Damage while holding a Shield» на abyss jewel;
- «+28 to Strength and Intelligence» на луке;
- fractured «50% increased Damage with Hits against Chilled Enemies».

## Запросы на проводку

1. **B — `design-generate.mjs` / `rare-replacement.mjs` (неактивные наборы и старые копии).** `legalizeBuildItems` работает по `build.slots` активного набора. `replace_items` добавляет новый предмет и не трогает остальные `ItemSet` и прежний `<Item>`. Предлагаемая правка при сборке прототипа: прогнать `legalizeItemText` по каждому rare `<Item>`, на который ссылается любой `ItemSet`, и заменить текст по id. Если неактивные наборы не нужны пользователю, проще удалить их и unreferenced `<Item>` из выдаваемого XML. Проверка: `node poe-db/scripts/agent.mjs item legality <dir>` → `item_sets.inactive_rare.unavailable_in_league` и `unreferenced_rare.unavailable_in_league` должны стать 0 (сейчас 8 и 4).
2. **B — `design-acquisition.mjs`, `acquisitionOf`.** Appraisal теперь сам применяет лимит аффиксов из implicit (`a.summary.affixes.capacity.modified_by_implicit === true`), поэтому `modified_affix_capacity_unverified` можно не ставить, а `too_many_*` снова судить:
   ```js
   const capacityApplied=a.summary?.affixes?.capacity?.modified_by_implicit===true;
   for(const w of a.warnings)if(w.code==='mod_above_item_level'||((!modifiedCapacity||capacityApplied)&&['too_many_prefixes','too_many_suffixes'].includes(w.code)))structuralFailures.push(w.code);
   if(modifiedCapacity&&!capacityApplied)reasons.push('modified_affix_capacity_unverified');
   ```
   (Заменяет две строки: цикл по `a.warnings` и `if(modifiedCapacity)reasons.push(...)`.) На текущих 85 rare статус не меняется: slayer Amulet остаётся unknown из-за «26% increased Dexterity».
3. **C — `pob-worker.lua` (по желанию).** `replace_items` оставляет заменённый предмет в списке `<Items>` без ссылки. Можно удалять прежний предмет, если на него больше не ссылается ни один набор. Иначе это делает экспорт B (п. 1).

## Открытые вопросы

- **Сверка по патчноутам 3.30 (нужна сеть, решение пользователя).** До неё остаются unknown с отдельной причиной:
  - Heist enchant (`EnchantmentHeist*`: «Explicit X Modifier magnitudes», «reduced Attribute Requirements»): даёт ли Heist enchant в 3.30;
  - Harvest alternate quality (`HarvestAlternate*`): есть ли крафт смены типа качества;
  - Scourge (`scourge_*`, Hellscape): есть ли источник в лиге;
  - Crucible (`crucible_*`): есть ли деревья на оружии;
  - Talisman enchant (`TalismanEnchant*`, 42 мода): откуда в 3.30 и на каких базах;
  - 174 Lab enchant с нулевым весом: удалены ли из Лабиринта.

  Veiled принят как доступный по записи 3.30.0b hotfix в `SOURCES-3.30.md`; если координатор считает этого мало, его тоже стоит сверить.
- Catalyst-качество у импортированных колец потеряно, поэтому «+42% chaos» остаётся unknown. Это честно, но если импорт PoB умеет сохранять `Catalyst:`, решатель его уже читает.
- Решатель сумм — доказательство существования. Если нужна точная группировка автора, нужен advanced copy (Ctrl+Alt+C).
