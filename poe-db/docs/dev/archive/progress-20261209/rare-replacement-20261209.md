# Замена rare при бюджете и легальности (SYSTEM-ROADMAP п. 3), 09.12.2026

Сессия пакета оборвалась до отчёта. Отчёт восстановлен в волне 0 по коду, тестам и private-замерам `research/lab/plan-20261209/rare-replacement-*`; то, чего нет в данных, не дописано. Коммитов нет, сеть не использовалась. Gates, denominators и сертификация не менялись.

## Что сделано

- Новый `scripts/rare-replacement.mjs` (`poe-rare-replacement/1`):
  - **Легализация по pinned-данным** (`legalizeItemText`, `legalizeBuildItems`). Причина `legacy_base_implicit_range` → строка переписывается в диапазон того же base implicit 3.30 (`rewriteToRange`: `(a-b)` → `(min-max)`, позиция `{range:r}` сохраняется, фиксированное значение прижимается к границе). `synthesis_implicit` и `eldritch_implicit_not_spawnable` → строка удаляется, счётчик `Implicits: N` уменьшается. После правки предмет проверяется заново; если он остался `unavailable_in_league`, статус `not_legalizable`. Остальные причины (например `base_not_released`) попадают в `unresolved`, легальность не угадывается.
  - **Кандидаты на слот** (`slotCandidates`). Порядок: легализованный предмет автора → дешёвые rare-соседи (`rareVariants`: drop одного аффикса или tier ниже; сосед с `unavailable_in_league`/`fail` отбрасывается) → unique слота с датированной market reference в пределах бюджета. Unique ранжируются по `itemProposalScore` + числу общих шаблонов строк с заменяемым предметом. У unique копируются sockets автора (`withSockets`).
  - **Цены** не смешиваются и не повышаются в классе. `market_reference` (`marketPrice`: snapshot poe.ninja по имени/variant, роллы/линки/corruption не оцениваются). `craft_estimated` (`rarePrice`: только через переданную функцию rare-craft-price, p90 + база). Иначе `unknown` с причиной. У всех записей `quote:false`.
  - **PoB gate** (`gateVerdict`). Проверяются replay validation (сбои, которые уже были у baseline, кроме легальности, идут в `preexisting`), `resources`, дефицит mana/life/ES, наличие урона, main skill, потеря applied Supports главного линка, падение elemental resist ниже min(75, baseline), минимумы запроса (life, weakest max hit). Урон и EHP — не gate, а trade-off: `deltaOf` пишет проценты к baseline.
  - **Предложения на билд** (`proposeRareReplacements`). Фаза 1: недоступные rare по порядку, первое прошедшее gate предложение применяется накопительно. Фаза 2 (только при бюджете запроса): неоценённые rare — round-robin по слотам; предложения без цены перечисляются, но не считаются (`skipped: price_unknown`). Прошедшие предложения бюджета применяются только с `applyBudget`. Один и тот же unique не применяется в два слота. Лимит вызовов `maxCalcs`.
  - `generatorItemLegality(state)` — сводка легальности предметов calculated state для результата генератора.
- `design-generate.mjs`:
  - seed-прототип: `legalizeBuildItems` до первых probe, легализованные предметы входят в `replace_items` базы (и в ветку «группа без слота»); conflict sets считаются по легализованным текстам;
  - `finishPrototype`: `replaceUnavailableRares` (резерв `RARE_REPLACEMENT_RESERVE = 8` вызовов на финиш; по умолчанию 2 вызова на недоступный слот + 2 на бюджет); при применённой замене XML и `final` берутся из последнего прошедшего расчёта;
  - `item_legality` и `rare_replacement` в записи прототипа; новый сбой `item_unavailable_in_league` по каждому недоступному слоту;
  - там же применена проводка Support utility из отчёта support-utility (`probes[].utility`).
- `design-blueprint.mjs`: `validateRequest` проверяет `craft_pricing`/`acquisition_mode` (`craftPricingOptions`) и новый `request.rare_replacement` (`validateRareReplacement`: `max_calcs` 0..64, `budget`, `apply_budget`, `craft_price` — boolean).
- `design-workflow.mjs`: `missingMandatoryText` — пропущенные обязательные сценарии с причиной из `missing_mandatory_detail` (проводка из отчёта sockets-scenarios).

Включение в генераторе: недоступные rare заменяются всегда. Бюджетные предложения — только для seed с `request.budget.amount` и без `rare_replacement.budget:false`. Craft-оценка соседей — только при `rare_replacement.craft_price:true`. Применение бюджетных предложений — только при `apply_budget:true`.

## Файлы

- новые: `scripts/rare-replacement.mjs`, `test/rare-replacement.test.mjs`;
- изменены: `scripts/design-generate.mjs`, `scripts/design-blueprint.mjs`, `scripts/design-workflow.mjs` (часть изменений этих файлов принадлежит пакетам craft-pricing, support-utility и sockets-scenarios);
- private: `rare-replacement-forecast.json` (прогноз + craft-дополнение), `rare-replacement-measure.mjs`, `rare-replacement-measured-offline.json`, `rare-replacement-measured.json`, `rare-replacement-measured-craft.json`, логи, `rare-replacement-generate-jugg/`.

## Тесты

`node --check` — ok для четырёх скриптов. `node --test test/rare-replacement.test.mjs` — 6/6:
- `rewriteToRange` (позиция ролла, прижатие, несовпадение числа токенов);
- legacy Amethyst Ring легализуется и выходит из `unavailable_in_league`;
- неразрешимые причины остаются недоступными;
- gate: preexisting не считается новым сбоем; главный линк, resist cap, дефицит ресурса — считаются;
- предложения: недоступный слот применяется через gate; бюджетные без цены не запускаются; лимит вызовов; без `applyBudget` бюджет не применяется;
- sockets у замены, `generatorItemLegality`, валидация запроса, текст missing mandatory.

## Замер против прогноза

Прогноз записан до замеров (`written_before_measurement: true`); до записи были один офлайн-вызов легализации на кольце jugg и один список кандидатов (отмечено в файле). Craft-дополнение записано после PoB-замера unique и до craft-прогона.

### Офлайн: 7 недоступных rare из 85 (выдача `delivery-metered`)

| | Прогноз | Факт |
|---|---|---|
| Легализовано | 6 (5–6) | **6**: 4 Amethyst Ring (`(17-23)` → `(13-19)`, у guardian `+23` → `+19`), Exarch «reduced Mana Cost of Attacks» удалён, Synthesis implicit удалён |
| Не легализуется | Ornate Quiver | Ornate Quiver (`base_not_released:unique_only`) |
| После легализации | 4 кольца → pass, если нет других unknown | pass 3, unknown 3, unavailable 1. Guardian Ring 2 → unknown (`text_not_in_3_30`); deadeye Helmet → unknown (`text_not_in_3_30`); slayer Ring 1 → unknown (`merged_or_out_of_range`, `corrupted_implicit_without_corrupted_flag`) |

Ни одна строка не стала pass без проверки: unknown остался unknown с причиной.

### PoB: jugg-ground-slam и saboteur-explosive-trap (прототипы табло 30.11)

| | Прогноз | Факт |
|---|---|---|
| jugg: недоступных rare | 1 | 1 (Ring 1) |
| jugg: легализованное кольцо проходит gate | да; Chaos resist −4, урон без изменений | да; `chaos_resist_total` 81 → 77, `ChaosResist` (с капом) 76 без изменений, урон/EHP/life 0% |
| jugg: вызовов | 2 | 2 (baseline + 1) |
| saboteur: недоступных | 0 | 0 (9/9 pass по легальности) |
| saboteur: бюджетных целей | 9 | 9 |
| saboteur: рассчитано предложений | 8 | 8 (лимит; 9 вызовов с baseline) |
| saboteur: прошли gate | **1 (0–3)** | **4 — вне диапазона** |
| Вердикт бюджета | не меняется | не меняется: market reference — не quote |

Прошли gate (все — unique с market reference, измерены по одному поверх baseline, не применены):
- Weapon 1 — Mon'tregul's Grasp, 2c: урон **−29.4%**;
- Gloves — Facebreaker, 1c: урон −11.5%, EHP −11.7%, life −269, chaos total −21;
- Ring 1 и Ring 2 — Circle of Ambition, 15c: EHP −5.1% / −3.8%, chaos total −16. Это один unique в двух слотах. Совместно эти два предложения не применимы: при `applyBudget` второй был бы пропущен (`unique_already_applied`). Счётчик `budget_with_passing_priced_proposal: 4` эту пару считает дважды.

Не прошли: Weapon 2 Bitterbind Point, Body Armour Atziri's Splendour, Boots Dusktoe — `resist_below_baseline_cap`; Helmet The Devouring Diadem — `resources_fail`, дефицит ES, resist. Belt (Hyperboreus) и вторые unique остальных слотов — `omitted_budget`.

Почему прогноз занижен: причина провалов угадана (resist — в 4 из 4 провалов), но gate по замыслу не судит потерю урона. Поэтому прошли и дешёвые unique с крупной потерей урона. Это trade-off в `delta`, а не пригодная замена. Решение о применении — за вызывающим (`apply_budget`) или за критериями запроса.

### Craft-оценка соседей (Saboteur, по одному соседу на слот, routes basic, 40 эпизодов, seed 1, без unique)

| | Прогноз | Факт |
|---|---|---|
| Соседей с `craft_estimated` | 3 (2–5) | **3**: Helmet, Body Armour, Belt — те же слоты, что в замере craft-pricing |
| Полных оценок | 1 (0–2) | **1**: Belt. Helmet и Body Armour — нижняя граница (`lower_bound_only_for: sockets`) |
| Прошли gate | 2 (1–4) | **3**: все три оценённых соседа (drop `IncreasedLife`): life −280 / −52 / −280, урон 0% |
| Weapons / Rings | после drop аффикса могут дойти до 5 успехов | не дошли: `no_success_in_episodes` у Weapon 1/2 и Ring 1/2 |
| Gloves / Boots | — | `not_estimable`: `implicit_outside_route` |

P90 (бюджет 300c): Helmet 214.45c, Body Armour 209.45c (обе — нижняя граница), Belt 304.67c (полная). Belt-сосед один выше бюджета задачи по p90; среднее — 131.76c. Время — 179 с; 12–13 с на оценённый rare, 31–43 с на rare без успехов. Ни одна оценка не стала quote, confirmed budget или pass по бюджету.

### Генерация jugg с проводкой (`rare-replacement-generate-jugg`, 59/60 вызовов)

Прогноза для этого прогона в файле нет. Три прототипа: seed — rejected (`mana_not_sustained`, `delivery_gate_unconfirmed`), source-2 и source-3 — passed. Офлайн-проверка активных слотов (волна 0): `unavailable_in_league` = 0 во всех трёх; в source-2 Ring 1 легализован до `(13-19)`.

В `report.json` генератора полей `item_legality` и `rare_replacement` не было: проекция прототипа в отчёте их не переносила. Исправлено в волне 0 (см. `baseline-20261209.md`). Сам прогон этого не покажет — нужен новый generate.

## Недоделано

- Отчёт пакета не был написан (закрыто этим файлом).
- Бюджетные предложения только измеряются по одному; совместное применение набора не считалось. Счётчик прошедших не учитывает повтор одного unique в двух слотах.
- Craft-оценка соседей в генераторе выключена по умолчанию (`rare_replacement.craft_price`). Задачи табло её не запрашивают; Saboteur estimated-вердикт не получает.
- Gate не судит потерю урона и EHP. Для бюджетной замены нужен критерий запроса (минимальный урон/EHP) или явная политика выбора. Это решение координатора, а не правка gate.
- В неактивных item sets прототипа остаются предметы с legacy-диапазоном (source-2: 3 кольца в наборах 3 и 4). Проверка легальности смотрит только активный набор.
- Табло не прогонялось. Ожидание из item-legality («5 задач invalid») теперь зависит от того, закрывает ли легализация их кольца при новом generate. По офлайн-замеру: champion ×2 и jugg — да; guardian — unknown вместо unavailable; deadeye Ornate Quiver остаётся unavailable.

## Запросы на проводку / дальше

- Связать замену rare с craft estimate по умолчанию для задач с бюджетом — решение волны 1 B (вместе с bench-стоимостью sockets/links: Helmet и Body Armour сейчас — нижняя граница).
- Источник legacy implicits — seed-предметы корпуса. Легализация в генераторе их закрывает; в самих seed-данных они остаются (волна 1 A проверяет, закрывает ли это `legalizeBuildItems` полностью).

## Открытые вопросы

- Применять ли бюджетные предложения автоматически, и с каким порогом потери урона/EHP.
- Легализовать ли неактивные item sets или удалять их из выдачи.
