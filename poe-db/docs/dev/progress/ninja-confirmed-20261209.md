# Пакет G: подтверждённые цены poe.ninja (09.12.2026)

Решение пользователя от 09.12: датированные цены poe.ninja — источник подтверждённой цены. Без сети, без табло, без commit.

## Что сделано

1. **Класс `market_snapshot_confirmed`** (`scripts/price-market-confirm.mjs`, подключён в `price-ledger.mjs` `quoteKit`). Строка снимка подтверждает цену и доступность компонента, если: `snapshot_cost_class: exact` + `snapshot_exact_variant`; подходит ровно одна строка (warnings только `stale_snapshot`); league/platform совпадают с рынком ledger; дата не старше 7 дней и не из будущего; у категории нет `inconsistent_currency_conversion`; у unique нет anoint/enchant/crafted/eldritch/Corrupted. Итог = `unit_chaos × quantity`. В строке ledger видны `user_quote: false`, source, date, snapshot_id, category; `exact_chaos` = user quotes + market, разбивка — `exact_breakdown`, счётчик — `market_snapshot_confirmation`. Иначе строка остаётся `unknown` с `market_snapshot.reasons`. Estimated остаются estimated, rare и craft estimate не затронуты.
   - Прежнее место блокировки: ledger требовал user quote (`variant_quote_missing`), а `quote-draft.json` всегда писал `quotes: []` и `availability: unknown`. (Статус `availability.status: market_snapshot`, упомянутый в LOCAL-PRICES, к этому времени уже не писался.) Теперь ledger применяет правило сам, без промежуточного файла. `quote-requests.json` получает `market_confirmation` (confirmed / not_confirmed + reasons), а `quote-draft` помечает подтверждённые строки и не требует для них evidence.
   - **Включение: по умолчанию.** Причины: (а) это решение пользователя о политике, а не неизвестное предпочтение задачи; (б) поле в request изменило бы `task_set_sha256` табло, и волна 2b не сравнивалась бы с волной 2 (`compare` требует один набор задач). Изменение кода и так меняет fingerprint. Отключение: `request.acquisition.market_snapshot_confirmation: false` или `quoteKit(..., {market:false})`.
2. **Разбор 43 позиций с причиной «price database unavailable or component not in feed».** Все 43 — магические или обычные **флаконы** (9 из 10 задач, во всех, кроме champion). База была доступна, поэтому текст причины был ложным. `componentsFromItem` относит magic/normal к виду `rare` (база + аффиксы), а `marketComponent` пропускает только unique/cluster. Ни одна строка feed не оценивает готовый магический флакон: это крафт, а не ошибка сопоставления. Исправлена причина: `magic item (Quicksilver Flask): no feed prices a finished flask…`. Отдельно 31 строку трансформаций дерева раньше помечали как `rare: …`, теперь у них причина `tree_transformation: …`.
   - **Настоящие ошибки сопоставления нашлись в других строках** (`prices-model.mjs` `matchesVariant`), их 13 строк волны 2 переходили из estimated в exact:
     - у gem quality 0 в feed нет `gemQuality`: Vaal Haste 20/0, Vaal Grace 20/0, Summon Skitterbots 21/0, Summon Lightning Golem of Hordes 20/0 и др.;
     - `links` в feed есть только у 5L/6L: Nomic's Storm (2L), Bones of Ullr (4L), Tabula Rasa;
     - PoB `Variant: Current` против строки без варианта: Atziri's Foible ×4, Ashes of the Stars. `Pre x.y` (legacy-версия) по-прежнему не сопоставляется.
   - **Ложный `inconsistent_currency_conversion`** (`price-refresh.mjs` `currencyConsistency`). Все предметные категории сравнивались с ближайшим по времени Currency-снимком: legacy stash-endpoint 13:20, Divine 130.8. А цены считаются по самому новому exchange-снимку 13:25 (Divine 250.8); его не брали из-за окна +5 мин. Предметы подразумевают 250.8, то есть фактического расхождения нет. Теперь сравнение идёт с тем снимком, который используется в расчётах (самый новый, если он в пределах ±1 дня от снимка предметов), иначе действует прежнее правило. Результат: 0 конфликтующих категорий вместо 8.
3. **Офлайн-замер** (`research/lab/wave2b-20261209/ninja-measure.mjs` → `ninja-measure.json`) на `quote-requests.json` волны 2, по текущей локальной БД (те же снимки 09.12).

## Замер против прогноза

| | прогноз (до кода) | правило без исправлений | итог |
|---|---|---|---|
| подтверждено из 206 | 20 | 10 (только Gemcutter's Prism: остальные категории под ложным конфликтом курса) | **29** (gem_quality 10, gem 12, unique 7) |
| задач полностью подтверждено | 0 | 0 | **0** |
| задач с rare/деревом без цены | 10 | 10 | **10** (119 строк) |
| задач с неподтверждёнными флаконами | 9 | 9 | **9** (43 строки) |

Прогноз 20 не учитывал ни ложный конфликт курса (он снизил бы результат до 10), ни ошибки сопоставления quality 0, links и `Current` (они добавили 13 exact-строк).

Остались без подтверждения 177 строк: 88 rare, 31 трансформация дерева, 43 флакона, 8 estimated (нет строки нужного варианта: Enlighten 3/20, Empower 4–5/20, Screams of the Desiccated (вариант Mirage), The Covenant (corrupted 6L), Vaal Discipline 18/0, Blood and Sand 6/20, Poacher's Mark 20/30), 5 неоднозначных строк (Bladefall of Impaling 20/20, Frostblink of Wintry Blast 20/20, Pact of Ghorr 20/20, Pyroclast Mine of Sabotage 20/0 — corrupted/uncorrupted; у Ralakesh's Impatience тип зарядов не разобран) и 3 строки с операциями вне снимка (anoint у Ashes, crafted у Rumi's, corruption у Covenant).

## Тесты

`node --check` для изменённых модулей. Целевые тесты: `price-market-confirm` (новый, 4), `price-refresh` (+1), `prices-model` (+1), `price-ledger`, `feasibility-budget`, `vendor-gems`, `design-acquisition`, `tree-transformation-manifest`, `design-variants`, `craft-estimate`, `rare-craft-price`, `socket-craft-price`, `analysis`, `enrichment`, `rare-replacement`, `design-workflow` — 113/113 pass. Полный `node --test` не запускался (его делает координатор).

## Запросы на проводку

- **reference-store.mjs** (`priceQuery`, примерно строка 93): там то же ближайшее сопоставление с Currency (`currencyAt`), поэтому `analyze`/`price get` продолжат показывать ложный `quote_warning: inconsistent_currency_conversion`. Нужна та же правка: брать Currency-снимок, используемый в расчётах (самый новый, ±1 день).
- **design-workflow.mjs:96**: передавать в `marketReferences` request, `marketReferences(..., {...market, request})`, чтобы opt-out отражался в `quote-requests`. В гайде (около строки 197) рядом с Exact chaos показывать `exact_breakdown.market_snapshot_confirmed` и `market_snapshot_confirmation.confirmed`.
- **scoreboard.mjs / scoreboard-qa.mjs** (сессия E): если табло считает классы цен, считать `market_snapshot_confirmed` отдельно от user quote; budget-блокер разбить на «rare/tree», «flask» и «нет строки или неоднозначно».
- **rare-replacement.mjs** (D+F): для уникальных замен можно звать `confirmMarketReference` и ставить подтверждённую цену вместо `market_reference`, если правило выполняется.

## Открытые вопросы (к пользователю через координатора)

1. **Флаконы (43 строки, 9/10 задач).** Магический флакон — база + alteration/bench, обычный — база. Feed готовые флаконы не оценивает. Варианты: (а) правило, как для vendor gems: «флаконы покупаются у NPC и докрафчиваются» (нужно заявление пользователя, как 26.11 для камней); (б) craft estimate (estimated, не quote); (в) пусть остаются unknown. Без решения эти строки блокируют 9 задач, даже если rare будут решены.
2. Rare и трансформации дерева (119 строк, 10/10 задач) остаются главным блокером, этот пакет их не трогает.

---

# Часть 2: стоимость rare по верхней границе оценки крафта (решение пользователя 09.12)

## Что сделано
- `rare-craft-price.mjs` `craftUpperBound`: класс `craft_upper_bound_confirmed`. Подтверждается только полная оценка: estimated, `total.complete`, база включена, finish полностью смоделирован, цены не старше 7 дней, `structural: pass`. Граница: craft p90 (mode craft), k_high × p90 (buy) или большая из двух (mode null — так во всех задачах волны 2, k_status `assumed`). В строке: `k_status`, k, best_route, snapshot (Currency+BaseType), даты, `user_quote: false`, `game_validated: false`.
- Ledger (`quoteKit`, опция `craft`, по умолчанию включено; отключение — `request.acquisition.craft_upper_bound_confirmation: false`): `exact_breakdown.craft_upper_bound_confirmed`, счётчик `craft_upper_bound_confirmation`, `budget_basis.relies_on_craft_estimates`. Finalize: `gate.budget_basis`, `report.budget_basis`, `report.certified_budget_note` («certified on a relaxed budget gate…»), если сертификация держится на крафте.
- Верхняя граница доказывает только «укладывается в бюджет». Если сумма с ней больше бюджета, статус `unconfirmed` + `status_reason: craft_upper_bound_exceeds_budget`; `over_budget` ставится, только если бюджет превышают одни user quotes и market rows.
- Исправлена ошибка порядка: rare раньше попадали в ветку market и до крафта не доходили. Теперь порядок market → craft → unknown, у каждого свои reasons.
- **Флаконы** (указание координатора): `design-acquisition.mjs` `magicAcquisition` (magic/normal) и `rare-craft-price.mjs` `magicCraftPrice`: база из BaseType feed + p90 расхода Transmutation → Alteration до целевых типов и тиров; bench — внутри маршрута. Маршрут только из Alteration — верхняя граница для alt/aug/regal. Класс тот же. Отдельного правила «как vendor gems» нет.
- **Трансформации дерева (31 строка)** — это не Timeless: Tattoo (champion: Kitava Warrior ×22, Ramako Fleetfoot ×6, Hinekora Shaman ×1) и Runegraft (hiero: Resurgence, occultist: Treachery). В локальном feed нет ни категории, ни строк для них, поэтому unknown с причиной `tree_transformation: no feed prices…`.
- Табло (`scoreboard.mjs`, `scoreboard-qa.mjs`, сессия E закончила): `price_classes` в строке задачи и в summary — счётчики `exact`, `market_snapshot_confirmed`, `craft_upper_bound_confirmed`, `rule_confirmed`, `estimated`, `unknown`; блокеры `rare_or_tree` / `flask_or_magic` / `no_line_or_ambiguous`; `tasks_relying_on_craft_estimates`. Критерий budget не меняется.

# Часть 3: категории для крафта и обновление цен (сеть разрешена пользователем)
- `fetch-economy.mjs` `craftCurrencyCategories` = Essence, Fossil, Resonator, Omen; `price-refresh.mjs` пробует exchange overview, затем stash; `prices-model.mjs` ищет `kind: currency` и в этих категориях. Lifeforce уже входит в Currency exchange (Primal/Vivid/Wild/Sacred), отдельного типа в API нет (exchange без строк, stash HTTP 404). Beast не добавлен: маршруты craft-lab его не тратят.
- `price refresh` 09.12.2026, снимки 15:14:23–15:14:40 UTC, Covens/pc, все через source-cache: Currency 108, UniqueWeapon 675, UniqueArmour 967, UniqueAccessory 368, UniqueFlask 39, UniqueJewel 178, UniqueTincture 5 (повтор после `database is locked`), SkillGem 7415, ClusterJewel 554, BaseType 18403, **Essence 78, Fossil 25, Resonator 4, Omen 12** (все четыре — exchange overview). Конфликта курса нет (`inconsistent_categories: []`). Отчёт — `research/lab/wave2b-20261209/price-refresh-report.json`.

## Замер (волна 2, 206 строк; `final-measure-before.json` / `final-measure-after.json`)

| | до обновления цен | после |
|---|---|---|
| market_snapshot_confirmed | 29 | 29 |
| rare: craft_upper_bound_confirmed (из 88) | 0 | **10** (все — маршруты Deafening Essence) |
| флаконы: craft_upper_bound_confirmed (из 43) | 0 | 0 |
| задач budget-confirmed (из 10) | 0 | **0** |

Прогноз части 2: 10–20 rare и 0 задач. Факт: 0 до обновления (11 строк упирались в `currency_price_unknown`), 10 после.

**Что блокирует rare (78 после обновления):** `no_success_in_episodes` 37 (40 эпизодов × 50 шагов мало для этих целей), `implicit_outside_route` 20 (eldritch), `structure_unknown` 14 (`unmatched_explicit_lines`, `not_in_base_pool`, `implicit_source_unverified`), `low_sample` 3, `fracture` 2, `influence` 1, неполная оценка 1. `currency_price_unknown` после обновления — 0.

**Флаконы (43):** у всех нет цены базы — флаконов нет в BaseType feed, а цена у NPC нигде не записана. Кроме того: качество (Glassblower's Bauble) и enchant (Instilling Orb) не входят в правила craft-lab (30 и 23 строки); `no_success_in_episodes` 7, `low_sample` 1.

**По задачам (после): что остаётся**
- champion 42/49: Tattoo 29, rare 8, неоднозначные или неполные unique/gem 5.
- deadeye 14/16: rare 9, флаконы 5.
- elem-fireball 14/18: rare 9, флаконы 5.
- guardian 15/21: rare 10, флаконы 4, Rumi's (crafted) 1.
- hiero 14/19: rare 6, флаконы 5, неоднозначные gem 2, Runegraft 1.
- jugg 15/16: rare 9, флаконы 4, gem без строки варианта 2.
- necro 14/17: rare 7, флаконы 5, Covenant/Vaal Discipline 2.
- occultist 15/18: rare 6, флаконы 5, Ralakesh/Pact/Empower 3, Runegraft 1.
- saboteur 11/17: rare 6, флаконы 5.
- slayer 13/15: rare 8, флаконы 5.

**Предупреждение о модели:** часть подтверждённых верхних границ абсурдно велика: Body Armour hiero 3.2·10¹¹ chaos, saboteur 9.1·10⁶, champion 2.1·10⁵ — p90 по нескольким успехам маршрута Essence of Greed. При mode null граница ещё и удваивается (k_high = 2, assumed). Такие строки уже не дают ложного `over_budget` (см. правку статуса), но цифры стоит проверить отдельно: k, число эпизодов, цена Essence.

## Тесты
`node --check` для всех изменённых модулей. Целевые: craft-upper-bound (4), price-market-confirm, price-ledger, feasibility-budget, price-refresh (+1: перебор эндпоинтов), prices-model, rare-craft-price, craft-estimate, design-acquisition, vendor-gems, scoreboard-qa (+1), scoreboard*, design-workflow, rare-replacement, analysis — 147/148. Провал `enrichment.test.mjs` («conflicting currency estimates…»): тест ждёт прежнее ближайшее сопоставление курса в `reference-store.mjs`, а координатор его как раз поменял. Тест нужно обновить вместе с той правкой (файл не мой).

## Запросы на проводку и открытые вопросы
- `rare-replacement.mjs`, `design-generate.mjs`: craft-оценку соседей можно подтверждать через `craftUpperBound`, чтобы кандидаты замен шли в бюджет тем же классом.
- **Флаконы:** без цены базы они не подтверждаются. Нужен источник: правило о цене базы у NPC (заявление пользователя) или категория баз флаконов в feed. Плюс правила Glassblower's Bauble и Instilling Orb в craft-lab — это пакет для владельца craft-lab.
- **Tattoo/Runegraft:** нужна категория poe.ninja с их ценами (если API её отдаёт; не проверял).
- **Rare `no_success_in_episodes` (37):** проверить, станет ли больше оценок при `craft_pricing.episodes`/`max_steps` выше значений по умолчанию (дольше, ~30 с на rare уже сейчас).

## Таблица причин после обновления (167 неподтверждённых строк из 206: 29 market + 10 craft подтверждены)

| группа | строк | причина |
|---|---|---|
| rare | 37 | `no_success_in_episodes` (40 эпизодов × 50 шагов) |
| rare | 20 | `implicit_outside_route` (eldritch implicit) |
| rare | 14 | `structure_unknown` (unmatched lines, not_in_base_pool, implicit source) |
| rare | 7 | `low_sample` 3, `fracture` 2, `influence` 1, неполная оценка 1 |
| флаконы | 35 | нет цены базы (база не в BaseType feed, цены у NPC нет) |
| флаконы | 8 | `no_success_in_episodes` 7 / `low_sample` 1 (только Alteration, 500 шагов) |
| флаконы (параллельно с базой) | 30 / 23 | качество (Glassblower's Bauble) / enchant (Instilling Orb) вне правил craft-lab |
| Tattoo / Runegraft | 29 / 2 | в feed нет категории |
| unique / gem | 15 | нет строки варианта или неоднозначно (corrupted/uncorrupted, тип зарядов), anoint/crafted/corruption вне строки |

Флаконы считаются в таблице один раз, по первой причине (35 + 8 = 43); строка «параллельно с базой» показывает пересечения. Итог: 78 rare + 43 флакона + 31 Tattoo/Runegraft + 15 unique/gem = 167.

## Что нужно, чтобы закрыть флаконы и rare (в волну 4)
1. **Флаконы — цена базы.** Записанное правило о цене базы флакона у NPC (заявление пользователя, как 26.11 для камней) или категория баз флаконов в feed. Без этого 0/43.
2. **Флаконы — Glassblower's Bauble и Instilling Orb** в правилах craft-lab (владелец craft-lab, с проверкой по патчу 3.30); затем `magicCraftPrice` перестанет считать их нижней границей.
3. **Rare `no_success_in_episodes` (37):** повторный замер с бо́льшими `craft_pricing.episodes` / `max_steps` или маршруты alt/regal/exalt и essence для редких целей; время ~30 с+ на rare.
4. **Rare eldritch (20):** модель Ember/Ichor в craft-lab — сейчас вне маршрутов.
5. **Rare `structure_unknown` (14):** разбор `unmatched_explicit_lines` / `not_in_base_pool` в appraise — это ошибки распознавания, а не цены.
6. **Tattoo/Runegraft (31):** проверить, есть ли тип в poe.ninja economy API, и добавить его в `price-refresh` так же, как Essence (тогда `market_snapshot_confirmed`).
7. **Абсурдные верхние границы** (до 3.2·10¹¹ chaos, Essence of Greed): проверить модель (p90 по 5 успехам, k = 2 assumed при mode null), прежде чем доверять им как «укладывается в бюджет».

Примечание к части 1: вопрос о флаконах закрыт указанием координатора (крафт, без правила vendor). Проводку в `reference-store.mjs` и `design-workflow.mjs` сделал координатор.
