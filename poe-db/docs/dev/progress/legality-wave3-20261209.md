# Легальность предметов, волна 3, пакет H (09.12.2026)

Исполнитель волны 3, пакет H. Коммитов нет, git index не трогался, сеть и PoB не использовались, табло не запускалось. Gates, denominators и политика сертификации не менялись.

## Итог

- Активные наборы табло волны 2 (88 rare): **74/14/0/0 → 76/10/2/0** (pass/unknown/unavailable_in_league/fail). Прогноз: 75–77 / 9–11 / 1–2 / 0 — совпал.
- `items_status` задач: pass 4 / unknown 6 → **pass 4 / unknown 4 / fail 2** (elem, necro: доказанная недоступность). Прогноз: 4 / 4–5 / 1–2.
- Ложных pass нет: переходов из pass нет ни в активных, ни в неактивных, ни в несвязанных наборах.
- Целевые тесты: `item-legality` + `item-appraise` 38/38 (4 новых), потребители appraise (`design-acquisition`, `feasibility-budget`, `feasibility-pob`, `rare-replacement`, `rare-craft-price`) 45/45.

## 14 строк: вердикт

| Строка | Вердикт | Причина | Итог |
|---|---|---|---|
| champion Gloves | **ложный unknown** | В тексте PoB `Implicits: 3` учитывает explicit «+129 to maximum Life». Заголовок объявляет `Prefix: {range:1}IncreasedLife8` (115–129). Строка читалась как unique implicit `IncreasedLifeUniqueQuiver21` | **pass** |
| occultist Belt | **ложный unknown** | `CatalystQuality: 20` без строки `Catalyst:`. «+54 to maximum Energy Shield» = `IncreasedEnergyShield11` ×1.2 | **pass** (`catalyst_type_inferred`) |
| elem Belt Abyssal Socket 1 | **настоящий** | «10 to 13 Added Spell Chaos Damage while holding a Shield»: этот текст в 3.30 дают только моды одной группы (`AbyssSpellAddedChaosDamageWhileHoldingAShieldJewel1-6`). Ни один tier не даёт min 10 при max 13, а сумма невозможна: на предмете один мод группы | **unavailable** `legacy_explicit_range` |
| necro Gloves | **настоящий** | Implicit «16% increased Damage over Time» — implicit Apothecary's Gloves до 3.30. По `data/changes-3.30.json` теперь «+14-18% to Damage over Time Multiplier». Base implicit нет, предмет не Corrupted и не Eldritch | **unavailable** `base_implicit_replaced` (+ строка rarity, см. ниже) |
| elem Ring 1, guardian Ring 2, necro Helmet (и строка necro Gloves) | нужна сверка с патчноутами | Старая формулировка «N% increased Rarity of Items found». Моды 3.30 `ItemFoundRarityIncrease*` (тот же stat `base_item_found_rarity_+%`) выводятся как «+N% to Item Rarity». Локальные источники не доказывают, что это переименование, а не замена | unknown (без изменений) |
| elem Weapon 1 | настоящий unknown | «+23 to maximum Mana» на Crystal Wand: у `IncreasedMana` нет веса на оружии. Гибрид `SpellDamageAndManaOnWeapon` не даёт одновременно 22% и 23 | unknown |
| elem Helmet | настоящий unknown | «13% Global Accuracy» + «10% Light Radius»: `LightRadiusAndAccuracyNew1` даёт только 9–11% accuracy, на шлеме нет другого источника, suffix заняты. Шаблон accuracy есть у многих групп, поэтому закрытая проверка неприменима | unknown |
| guardian Body Armour | настоящий unknown | 4 строки prefix на str_int body. Плоского Armour нет в пуле, гибрид Armour/ES даёт ES не больше 72 | unknown |
| occultist Helmet | настоящий unknown | +109 Armour / +62 ES на str_int шлеме: ни один tier гибрида не подходит к обоим значениям; 4 prefix вместе с crafted | unknown |
| jugg Amulet, occultist Body Armour, champion Weapon 1 | не тронуты | `enchant_source_unverified_3_30`: Talisman, Heist, Harvest alternate quality | unknown |

## Что сделано (код)

1. **Заголовок аффиксов PoB** (`item-appraise.mjs`, `parseItemText` → `pob_affixes`; `reclaimHeaderAffixes`). Однострочный аффикс из `Prefix:`/`Suffix:` может стоять не среди explicit-строк, а в блоке `Implicits:`. Тогда он забирает оттуда строку, которую рисует его диапазон 3.30, при условиях: строка не Eldritch и не объясняется base implicit. Предупреждение — `pob_implicit_count_includes_affix`.
2. **Вывод типа catalyst** (`appraiseItem` → обёртка над `appraiseCore`). Если есть `CatalystQuality` без имени catalyst, перебираются 12 catalyst. Catalyst принимается, только если с ним не остаётся ни несопоставленных строк, ни natural-мода вне пула. Это доказательство существования легального предмета, а не catalyst автора. Иначе остаётся немасштабированный разбор с предупреждением `catalyst_type_unknown`. Для occultist Belt выбран первый подходящий — Sinistral (Tempering тоже подходит).
3. **Legacy explicit range** (`legacyExplicitGroup`, закрытая проверка). Несопоставленная natural-строка получает `legacy_explicit_range` при условиях:
   - её шаблон во всей базе 3.30 (любой домен, uniques включены) рисуют только аффиксы одной группы;
   - ни один tier группы не содержит значение;
   - предмет не масштабирован.

   В `item-legality.mjs` это `unavailable_in_league`.
4. **Base implicit заменён** (`item-appraise.mjs`, legality implicits). Условия: у базы есть implicit, ни один не сопоставлен, на его месте строка unique/другой базы, а предмет не Corrupted, не Eldritch и не Synthesised. Тогда это `base_implicit_replaced:<id>`, `unavailable_in_league`. Corrupted-случай намеренно не трогается: Vaal мог заменить implicit, а флаг потерян.
5. В `SOURCE_EVIDENCE` добавлены `legacy_explicit_range` и `base_implicit_replaced`.

`build-feasibility.mjs` и `item-legality-report.mjs` не менялись.

## Файлы

- изменены: `scripts/item-appraise.mjs`, `scripts/item-legality.mjs`, `test/item-legality.test.mjs` (+4 теста);
- private: `research/lab/wave3-20261209/legality-forecast.json` (прогноз до кода), `legality-before.json`, `legality-after.json`.

## Замер (офлайн, `item legality` по `scoreboard-wave2-20261209`)

| | pass | unknown | unavailable | fail |
|---|---|---|---|---|
| активные, до | 74 | 14 | 0 | 0 |
| активные, прогноз | 75–77 | 9–11 | 1–2 | 0 |
| **активные, после** | **76** | **10** | **2** | **0** |
| неактивные (105), до → после | 82 → 82 | 20 → 20 | 0 → 0 | 3 → 3 |
| несвязанные (79), до → после | 48 → 48 | 26 → **25** | 0 → **1** | 5 → 5 |

Прогноз для неактивных (82–85 / 16–20 / 0–3 / 3) и несвязанных (48–51 / 22–26 / 0–3 / 5) выполнен по нижней границе pass. Единственный переход вне активных наборов: champion, несвязанный предмет 23 (Tornado Wand с «Adds 4 to 82 Lightning Damage to Spells and Attacks» вместо base implicit 3.30 `SpellDamageOnWeaponImplicitWand16`), unknown → `base_implicit_replaced`.

## Запросы на проводку

1. **I — `rare-replacement.mjs` / `design-seed-repair.mjs` (seed-тексты).**
   - Legacy-строки из авторских seed: Apothecary's Gloves с «increased Damage over Time» и abyss jewel с «10 to 13 … Chaos» теперь дают `item_unavailable_in_league`, то есть их можно заменять как недоступные, как legacy-кольца.
   - Champion Gloves: можно нормализовать `Implicits: 3` → `Implicits: 2` и перенести «+129 to maximum Life» в explicit. Сейчас PoB считает строку implicit; число Life то же.
2. **I — формулировка Item Rarity.** Если координатор подтвердит переименование по патчноутам, можно переписывать «N% increased Rarity of Items found» в «+N% to Item Rarity» в `legalizeItemText`. Тогда 3 предмета, у которых это единственная причина, станут судимыми. На перчатках 20% возможны только суммой prefix и suffix — решатель merged lines это покрывает.

## Дозадание: `enchant_source_unverified_3_30` (сеть)

Сеть разрешил пользователь напрямую в этой сессии. Первую попытку, когда разрешение пришло только от координатора, права сессии отклонили.

- **Хосты.** В `source-cache.mjs` добавлены `www.pathofexile.com` и `www.poewiki.net` с ограничением по путям: только `/forum/view-thread/<id>` и `/forum/view-forum/{patch-notes,announcements}`, а также страницы вики (`/wiki/…`, `index.php?…&action=raw`). Остальные правила кэша не менялись.
- **Кэш.** Всё скачано через `cachedSource` в `poe-db/cache/research` (git-ignored) с URL, sha256 и `obtained_at` 2026-12-09:
  - PoE Wiki, raw: `Version 3.17.0`, `3.22.0`–`3.29.0`, `Heist`, `Harvest`, `Harvest crafting`, `List of harvest crafting options`, `Talisman`, `Scourge`, `Crucible Forge`, `Crucible league`, `Quality`, `Modifier`, `Tailoring Orb`, `Tempering Orb`, `Grand Heist`;
  - официальный тред 3408442.
- **Ограничение.** У raw-страниц вики нет revid, поэтому версия источника фиксируется через sha256 и дату в кэше.

### Вердикты (данные: `SOURCE_VERDICTS_3_30` в `item-legality.mjs`, у каждого есть provenance)

| Источник | 3.30 | Цитата / источник |
|---|---|---|
| Heist enchant | **available** на Body Armour (Tailoring) и оружии (Tempering); на других классах — unavailable | «obtained from Curio Displays in the final reward rooms of any Grand Heist» — Wiki `Tailoring Orb`; Heist есть в 3.30 (`data/changes-3.30.json`) |
| Heist enchant: White Socket / Only R/G/B Sockets | **unavailable** (`heist_enchant_removed_3_29`) | «no longer appear on Heist Rewards or from Tailoring and Tempering Orbs» — Wiki `Version 3.29.0` |
| Harvest alternate quality | **available** на Body Armour и оружии | «Add an enchantment to body armour or weapons that changes its quality bonus» — Wiki `Harvest crafting`; в 3.25–3.30 не удалялся |
| Talisman enchant | **available** только как enchant своей базы Talisman (PoB Bases `enchantIds`), иначе unavailable (`talisman_enchant_wrong_base`) | «Talismans now have special Enchantment Modifiers, rather than special Implicit Modifiers» — Wiki `Version 3.29.0` |
| Scourge | **unavailable** (`scourge_not_core`) | «The Scourge mechanic has not been added to the core game» — Wiki `Scourge` |
| Crucible | **unavailable** (`crucible_not_core`) | «Crucible will not be going core» — [тред 3408442](https://www.pathofexile.com/forum/view-thread/3408442); в 3.22–3.30 не вернулся |
| Lab enchant с нулевым весом | unknown (без изменений) | в 3.25–3.30 нет записи об удалении конкретных enchant |

Код: `specialSourceVerdict(source, {modId, itemClass, baseName})` используют `classifyImplicit` (строки в implicit-блоке) и блок enchant в `item-appraise.mjs`. Причину `enchant_source_unverified_3_30` теперь дают только источники без вердикта.

### Замер после дозадания

| | pass | unknown | unavailable | fail |
|---|---|---|---|---|
| активные (88) | 76 → **79** | 10 → **7** | 2 | 0 |
| неактивные (105) | 82 → **84** | 20 → **17** | 0 → **1** | 3 |
| несвязанные (79) | 48 → **49** | 25 → **24** | 1 | 5 |

- **`items_status` задач:** pass 4 / unknown 4 / fail 2 → **pass 6 / unknown 2 / fail 2**. Добавились jugg и champion. Остались unknown: guardian (Body Armour, Ring 2) и occultist (Helmet).
- **Активные, все три enchant → pass:**
  - jugg Amulet — Taurus Talisman со своим enchant;
  - occultist Body Armour — Heist Defence enchant на Body Armour;
  - champion Weapon 1 — Harvest elemental quality на оружии.
- **Неактивные и несвязанные:**
  - 3 → pass (jugg 2 набора, occultist 1);
  - 1 → unavailable: guardian, набор 19, предмет 57 — Scourge (Hellscape) мод и Vaal implicit без `Corrupted`.
- Переходов из pass нет.

### Item Rarity

Пока была сеть, проверил «increased Rarity of Items found» → «+X% to Item Rarity». В 3.25 патчноуты ещё пишут «increased Rarity of Items found». В 3.22–3.30 прямой записи о переименовании нет; в 3.30 есть только «Decreased the efficacy of player Item Rarity». Доказательства нет, поэтому 4 строки остаются unknown.

## Тесты

`node --check`: `item-appraise`, `item-legality`, `source-cache`. Целевые:
- `item-legality` + `item-appraise` 38/38. Два старых теста переписаны под новую семантику (Talisman, Heist/Harvest по классу); добавлены проверки unavailable на чужом классе, для удалённого socket-enchant и для Talisman enchant на чужой базе.
- Потребители (`design-acquisition`, `feasibility-*`, `rare-replacement`, `rare-craft-price`, `source-cache`/`environment`) — 54/54.

## Открытые вопросы

- Формулировка Item Rarity — см. выше: 4 строки (elem Ring 1, guardian Ring 2, necro Helmet, necro Gloves).
- 174 Lab enchant с нулевым весом: в патчноутах 3.25–3.30 конкретных удалений нет, остаются unknown.
- 4 настоящих unknown (elem Weapon 1, elem Helmet, guardian Body Armour, occultist Helmet) — заменять генератором.
- `source-cache.mjs` не входит в мой список файлов: правка — две строки с allowlist хостов и путей под это дозадание.
