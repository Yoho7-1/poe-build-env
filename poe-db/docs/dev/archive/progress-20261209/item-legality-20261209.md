# Легальность предметов, шаг 2 (09.12.2026)

SYSTEM-ROADMAP п. 1. Не закоммичено; полный `node --test` и интеграция документов — за мастер-сессией.

## Что изменилось

1. **Implicits по этапам источников** (`item-appraise.mjs`). Порядок: base → Eldritch (только у предметов с флагом Exarch/Eater или со строками `{exarch}/{eater}`) → corruption → весь домен. Внутри источника сначала моды с весом > 0 на тегах базы в 3.30, затем моды с нулевым весом (legacy). Одна несопоставленная строка больше не пересчитывает все остальные по всему домену.
2. **Fallback на текст RePoE.** Перевод Craft Lab не рендерит 5474 мода 3.30.0.4, среди них все tiers local `% increased Physical Damage`, Focus-крафты верстака, freeze/bleed chance. Такие моды раньше вообще не индексировались. Теперь их шаблон и диапазоны берутся из `mod.text`. Eldritch-варианты «Presence» исключены: в их тексте нет условия, и они ложно объясняли бы обычную строку.
3. **Блок `Implicits: N` как в pinned Item.lua.** Счётчик покрывает enchant, scourge и implicit. Внутри блока `{enchant}` или `{crafted}` — это enchant. Раньше `{enchant}{crafted}+1 to Maximum Endurance Charges` попадал в implicits и сопоставлялся с Vaal-implicit.
4. **Резервный индекс explicit.** К нему добавлены принудительные моды ископаемых (Hollow Fossil → `DelveAbyssJewelSocket1`, «Has 1 Abyssal Socket») и моды верстака. Строка верстака без `{crafted}` видна как `natural_line_matched_bench_mod`.
5. **Merged lines (доказательство существования).** Несопоставленная строка считается объяснённой, если её значение — сумма двух однострочных модов natural pool с тем же шаблоном. Условия: у модов нет общей группы ни между собой, ни с уже сопоставленными модами, и лимит prefix/suffix соблюдён. Вместо `merged_lines_possible` появляется предупреждение `merged_lines_resolved`. Только для обычной копии: advanced copy задаёт группировку сама.
6. **Слой легальности** (`item-legality.mjs`, новый). Для каждой implicit- и enchant-строки определяется источник и его доступность. Из каждого рассуждения ровно три исхода:
   - `available`: base implicit в диапазоне; спавнящийся Eldritch на предмете с флагом; спавнящийся Vaal-implicit на Corrupted (не больше двух); essence/fossil для этого класса; Labyrinth enchant; anoint.
   - `unavailable_in_league` (доказано pinned-данными): значение вне диапазона base implicit 3.30 при отсутствии другого источника на этом предмете (`legacy_base_implicit_range`); Synthesis implicit (audit #30); Eldritch с нулевым весом в 3.30 (audit #29); база с `release_state` unique_only/legacy (`base_not_released`).
   - `unknown` с точной причиной: Heist enchant, Harvest alternate quality, Scourge, Crucible (`*_source_unverified_3_30`: в источниках репозитория доступность в 3.30 не подтверждена); Vaal-implicit без `Corrupted`; Eldritch без флага; unique/Mutated-мод на rare (`unique_modifier_on_rare`); implicit другой базы.
   - Несопоставленные строки получают класс: `text_not_in_3_30` (шаблона нет ни у одного мода 3.30, например «increased Rarity of Items found» — в 3.30 это «+X% to Item Rarity»), `merged_or_out_of_range`, `unique_modifier_text`, `other_source_text`.
   - Enchant-блок теперь проверяется: раньше любой enchant проходил без проверки.
7. **Вердикт предмета** (`build-feasibility.mjs`). Сбой структуры в acquisition остаётся `fail`. Если хоть одна строка недоступна, предмет получает `legality_status: unavailable_in_league`, а `status: fail` выставляется для всех потребителей, которые знают только pass/unknown/fail. Иначе любая причина даёт `unknown`; `pass` — только при пустом списке. Код сбоя доставки — `item_unavailable_in_league` (отдельно от `item_structural_failure`).
8. **Отчёт** (`item-legality-report.mjs`, новый). Чистая функция `summarizeItemLegality(reports)`, а также `deliveredXmlFiles(dir)`, `itemLegalityReport(dir)` и `itemLegalityCommand`/`itemLegalityHelp`. Считает rare по статусам и классам причин: items, sole, статусы. Ручной подсчёт не нужен.

## Файлы

- изменены: `scripts/item-appraise.mjs`, `scripts/build-feasibility.mjs`, `test/item-appraise.test.mjs`;
- новые: `scripts/item-legality.mjs`, `scripts/item-legality-report.mjs`, `test/item-legality.test.mjs`;
- прогноз: `research/lab/plan-20261209/item-legality-forecast.json`.

## Тесты

Запускались `node --check` для четырёх скриптов и целевые тесты: `item-appraise` (15, из них 7 новых: staged implicits с base + corrupted на Amethyst Ring, legacy-диапазон, Eldritch только с флагом и legacy Eldritch, fallback на текст, блок `Implicits: N`, классы строк и Hollow Fossil, merged pair), `item-legality` (8 новых), `design-acquisition`, `feasibility-budget`, `rare-craft-price`, `craft-estimate`, `design-state`, `price-ledger`, `design-state-export`, `architecture-repair`. Итого 68/68. Полный набор не запускался.

## Замер

Повторный appraisal уже выданных артефактов: rare-предметы в `tasks/*/prototype.xml` табло `scoreboard-item-legality-1-20261130` и в `*/imported.xml` выдачи `delivery-metered`. В обоих каталогах одни и те же 85 предметов. Табло не прогонялось, PoB не запускался.

| Код | pass | unknown | unavailable_in_league | fail |
|---|---|---|---|---|
| HEAD da980b5 (перемерено; в коммите написано 45/40) | 44 | 41 | — | 0 |
| рабочее дерево до сессии (только staged implicits) | 50 | 35 | — | 0 |
| прогноз | 54–56 | 22–24 | 7 | 0 |
| **после** (оба каталога) | **55** | **23** | **7** | **0** |

Прогноз не слепой: до его записи я видел промежуточный прогон (55/23/7). Это отмечено в файле прогноза.

Все 11 переходов unknown → pass проверены по источникам строк: base, Eldritch с флагом и весом > 0, Essence of Loathing на шлеме, Vaal-implicit на Corrupted ring, Focus-крафты с `{crafted}`, local phys% через fallback на текст. Неподтверждённая строка в pass не перешла.

Unavailable (7):
- 4 Amethyst Ring без `Corrupted` с implicit «+(17-23)%»; в 3.30 RePoE и PoB 2.68.1 дают 13–19. Это champion ×2, jugg, guardian; у champion и jugg это кольца генератора с `Crafted: true`;
- Ornate Quiver (unique_only);
- Exarch «reduced Mana Cost of Attacks» (вес 0 в 3.30);
- Synthesis implicit.

Главные причины оставшихся unknown (items/sole):
- merged_or_out_of_range 14/0 — каждый раз вместе с `structural_grouping_unknown`;
- `not_in_base_pool` 8/2;
- `text_not_in_3_30` 6/2 (rarity-строки);
- Vaal без `Corrupted` 3;
- Heist enchant 3;
- `unique_modifier_on_rare` 3/1;
- Harvest alt quality 2/1.

**Следствие для табло.** `unavailable_in_league` даёт item `fail`, поэтому при следующем прогоне validation 5 задач станет invalid: champion, deadeye, guardian, jugg, slayer (сейчас 10/10 replay-valid). Это не изменение gate, а новый доказанный вердикт. Решение об интеграции за мастером.

## Открытый остаток

- **Генератор выдаёт кольца со старым диапазоном implicit.** Это `(17-23)` у Amethyst Ring, источник — seed-предметы корпуса или kit. Файлы `design-kit`/`design-generate` не мои; задача для их владельца.
- **Merged lines с гибридами.** Нужен решатель, который делит строку между гибридом и одиночным модом и учитывает вторую строку гибрида. Пример: «278% increased Physical Damage» и accuracy. Парный решатель для одиночных модов на этих артефактах ничего не закрыл.
- **Доступность Heist enchant, Harvest alternate quality, Scourge, Crucible в 3.30.** В репозитории нет источников; нужна сверка с патчноутами. Сеть — только по запросу пользователя.
- **Нет масштабирования магнитуды.** Не учтены Simplex Amulet «100% increased Explicit Modifier magnitudes», Heist «Explicit Defence Modifier magnitudes» и catalyst quality: их строки сейчас попадают в `merged_or_out_of_range`.
- **Enchant без `{enchant}` в explicit-блоке**, например «10% increased Movement Speed if you haven't been Hit Recently» на Legion Boots. Остаётся unknown.
- **Привязка Labyrinth enchant к классу предмета не проверяется.** Совпадение по шаблону считается доступным.

## Запрос на подключение CLI (agent.mjs, правит мастер)

```js
// в объекте lazy-модулей (строка 19 рядом с appraise):
legality: lazy('./item-legality-report.mjs'),
// в маршрутизаторе рядом с `item appraise` (строка 88):
if(command==='item'&&rest[0]==='legality') return mod.legality().itemLegalityCommand(rest.slice(1));
// в help рядом с ...mod.appraise().appraiseHelp (строка 230):
...mod.legality().itemLegalityHelp,
```

Пример: `node poe-db/scripts/agent.mjs item legality research/lab/benchmarks/scoreboard-item-legality-1-20261130` (по умолчанию краткий вывод, `--view full` добавляет reasons и задачи, `--out f.json` сохраняет полный отчёт).
