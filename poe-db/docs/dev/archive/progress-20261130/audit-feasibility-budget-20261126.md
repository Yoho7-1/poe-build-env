# Аудит достижимости и бюджета — 26.11.2026

## Краткий вывод и границы

Полная ведомость существенно безопаснее старой оценки через цену базы: неизвестные компоненты блокируют `within_budget`, готовые предметы оплачиваются вместе с операциями, craftsim не заменяет локальные quotes. Однако доверять `certified` как доказательству достижимости всего комплекта пока нельзя. Найдены статически достижимые разрывы идентичности roll, контекста платформы, проверки физических Links/colors и отделения цены готового варианта от цены категории.

Это аудит исходников, а не воспроизведение регрессий. Прочитаны AGENTS, HANDOFF, NEXT-SESSION, локальная передача, текущая таблица SYSTEM-PROGRESS, S2/S3 и связанные критерии SYSTEM-ROADMAP. Выполнен только read-only bootstrap; код, сохранённые tests и pinned PoB Lua читались точечно. PoB, tests, generate, craftsim, benchmark, обучение, сеть, UI и operation lock не запускались. Написан только этот файл. Номера строк относятся к рабочему дереву на момент чтения, которое используют и другие сессии.

Severity: P1 — до доверенной выдачи/сертификации; P2 — следующий пакет качества расчёта и восстановления. «Подтверждён» ниже означает установленный вызывающий путь в коде; конкретный runtime-выход не получался.

## Конкретные находки

### F1 — P1: identity quote не включает XML ModRange, влияющий на roll

**Путь:** `poe-db/scripts/analysis-candidates.mjs:189` сохраняет от Item только `text`; `poe-db/scripts/price-ledger.mjs:11` и `:12` хешируют этот текст для Items/Jewels. В pinned PoB `poe-db/vendor/pob/src/Classes/ItemsTab.lua:1311` читает дочерний `ModRange`, а `:1323` присваивает его `list[id].range`, если нет `rangeFromValue`. Запись ModRange находится в `:1418` и далее.

**Сценарий:** два XML имеют одинаковый ranged item text, но разные `ModRange` у той же строки. PoB получает разные rolls, manifest оставляет прежний `variant`. Ранее записанные цена и availability продолжают подходить к изменённому предмету. `xml_sha256` комплекта меняется, но quote сопоставляется по `id + variant`, а не по этому SHA (`price-ledger.mjs:30`). Replay проверяет новый XML, а не соответствие старому рыночному доказательству.

**Последствие:** дорогой roll может наследовать цену более слабого; затрагиваются и Jewels/Clusters с ranged lines. Полный hash XML/state этот дефект цены не устраняет.

**Уверенность:** высокая для ветки ModRange. Не каждый mod чувствителен к нему: фиксированные значения и `rangeFromValue` исключены. Атрибуты `variant/variantAlt*` тоже теряются readBuild, но современные тексты дублируют Selected Variant; универсальный обход через эти атрибуты здесь не заявляется.

### F2 — P1: локальный finalize игнорирует платформу запроса

**Путь:** `poe-db/scripts/price-finalize.mjs:108` валидирует request, но `:135` передаёт в quoteKit `platform ?? data.platform`, без `request.platform`. `poe-db/scripts/design-local-search.mjs:38` и `poe-db/scripts/design-generate.mjs:1393` передают request, quotes и budget, не передавая platform отдельным аргументом.

**Сценарий:** запрос задаёт платформу, отличную от `pc`, а локальный файл quotes относится к `pc`. Локальный generate/finalize проверяет quotes относительно их собственной платформы, поэтому `market_context_unconfirmed` не появляется. При остальных выполненных условиях выбирается `within_budget` для другого рынка. Обычный generate в `design-generate.mjs:1041` использует request.platform и этим конкретным дефектом не затронут.

**Последствие:** одинаковый request имеет разную строгость между обычным и local/plans путями. Свободный `--platform` у price finalize также может конфликтовать с request без обнаружения конфликта.

**Уверенность:** высокая. League запроса сейчас явно отвергается `design-blueprint.mjs:333`; это известное ограничение, а не подтверждённый аналогичный обход league.

### F3 — P1: sockets=pass проверяет количество, но не физические Links/colors

**Путь:** `poe-db/scripts/design-state.mjs:72`–`:74` присваивает sockets pass при отсутствии двух типов предупреждений. Их источник в pinned PoB — `poe-db/vendor/pob/src/Modules/CalcSetup.lua:1348`–`:1399`: число enabled gems сравнивается с числом gem sockets. Здесь не проверяется размещение всех skill groups в связанных компонентах и соответствие цветов. `price-finalize.mjs:128`–`:138` принимает внешний XML через calculatedState/replay без отдельного socket-plan validator.

**Сценарий:** Body Armour имеет шесть раздельных sockets либо недостаточно подходящих цветов, а XML Skill содержит одну группу из шести gems. Число gems не превышает число sockets; PoB Skill group является расчётной группой, и отсутствие предупреждения о количестве не доказывает физическую связность. Аналогично Enlighten в расчётной группе может влиять на reservation при неподтверждённых физических Links.

**Последствие:** pass/`certified` переоценивает объём socket evidence. Цена реально существующего предмета с указанными sockets не подтверждает возможность заявленного skill group. Генератор и search умеют строить sockets по группам, но это не покрывает прямой finalize импортированного XML/плана.

**Уверенность:** высокая для отсутствия проверки в вызывающем пути. Конкретные DPS/reservation без запуска PoB не проверялись.

### F4 — P1: известный acquisition failure не блокирует сертификацию

**Путь:** manifest прикладывает `rareAcquisition` (`price-ledger.mjs:11`). Acquisition фиксирует, например, `mod_above_item_level` и превышение prefixes/suffixes (`design-acquisition.mjs:32`). Но quoteKit (`price-ledger.mjs:30`–`:43`) не использует `acquisition.complete/reasons`. В состоянии Items pass означает только отсутствие unparsed строк (`design-state.mjs:38`); `price-finalize.mjs:117` вычисляет certified по state checks, а `:138` eligibility — по export/request/ledger.

**Сценарий:** импортированный rare содержит распознаваемые PoB строки, но appraisal устанавливает невозможный ilvl или превышение аффиксов. Пользовательские quotes для его hash имеют все формальные поля. Если прочие state checks проходят, acquisition failure не участвует ни в eligibility, ни в certified.

**Последствие:** цена и availability, импортированные как запись пользователя, могут заместить проверку уже известного структурного противоречия. Наличие источника строки не исправляет невозможную комбинацию.

**Уверенность:** высокая для отсутствующего гейта, средняя для получения конкретного certified XML без runtime-прогона. Не предлагается автоматически отклонять любой `complete:false`: влияние/corruption могут означать лишь непокрытый способ получения. Нужно разделить доказанный fail и unknown; независимая проверка всех listings остаётся заявленным omitted.

### F5 — P1: quote-draft повышает цену категории до exact готового предмета

**Путь:** `poe-db/scripts/design-variants.mjs:29` отдаёт для Unique только kind/name/slot; `:40`–`:44` для Cluster — base/passives/enchant без explicit notables и rolls. `prices-model.mjs:129`–`:143` при отсутствующих фильтрах выбирает дешёвую подходящую строку как exact; `:183`–`:187` делает то же для Cluster base/enchant. `price-finalize.mjs:34` использует первый компонент, а `:48` переносит его стоимость на hash полного Item и автоматически копирует `includes` всех операций.

**Сценарий:** запрос quote на 6-Link Unique с конкретными rolls/corruption/anoint либо Cluster с конкретными notables. Снимок цены имени/базы становится `cost_class:exact` в draft для полного готового предмета. Смена только `availability.status/source`, к которой направляет note draft, позволяет принять эту стоимость как цену готового варианта, хотя Links/rolls/notables/operations не были установлены ценовым источником.

**Последствие:** различие между рыночной справкой и exact delivered quote сохраняется только до подтверждения availability. Автозаполнение includes особенно опасно: оно выглядит как подтверждённое покрытие операций.

**Уверенность:** высокая. Нет автоматического pass нетронутого draft: `market_snapshot` корректно остаётся unknown. Дефект — ложная область exact и предлагаемый переход после подтверждения только доступности, а не обход этого первого блокиратора.

Дополнительно marketReferences вызывает default price context (`price-finalize.mjs:38`, `design-variants.mjs:248`) и cache не включает рынок/снимок; persist создаёт draft с фиксированной league по умолчанию и default pc (`price-finalize.mjs:117`). Reference не сохраняет platform/league из quote. Контекст draft надо получать из фактического источника, а не восстанавливать default значениями.

### F6 — P2: существующие, но невалидные quotes исчезают из списка действий

**Путь:** `poe-db/scripts/price-finalize.mjs:19` экспортирует только `variant_quote_missing`. Ledger различает истёкшую дату, неправильный рынок, неподтверждённый FX/availability и неполные includes (`price-ledger.mjs:34`–`:41`), но эти причины не попадают в quote-requests.

**Сценарий:** quotes есть на весь комплект, но просрочены либо не покрывают операции. Ledger unconfirmed, quote-requests пуст. Автоматизированный путь «заполнить отсутствующие данные → финал» не даёт пользователю списка необходимых обновлений.

**Последствие:** честная блокировка бюджета сохраняется, однако восстановление оказывается тупиком или провоцирует ручное подтверждение неверных данных.

**Уверенность:** высокая. Исправление — экспортировать все unconfirmed components с actionable reasons; не выдавать отсутствие missing rows за готовность.

### F7 — P2: fractured marker не исключает rare из обычного craftsim

**Путь:** `poe-db/scripts/item-appraise.mjs:303` и `:352` сохраняют per-mod `fractured`. `design-acquisition.mjs:34` проверяет только отдельную header flag `Fractured Item`; `:38` не переносит fractured в operations, `:48`–`:49` создаёт normal base и min_tier target без fracture.

**Сценарий:** PoB rare имеет `{fractured}` на строке mod, без отдельной header flag. При отсутствии других проблем acquisition может получить complete=true, хотя собственное omitted обещает исключить fractured acquisition. `craftEstimate` допускает такой record по complete (`craft-estimate.mjs:74`) и моделирует обычные rerolls.

**Последствие:** оценка относится к unfractured tier target вместо указанного fractured варианта. Смена/удаление fractured строки в соседях также не сопровождается объяснением смены способа получения. Покупка другого предмета возможна; невозможность такой покупки здесь не утверждается.

**Уверенность:** высокая для потери маркера. Итог не попадает в ledger автоматически, поэтому severity ниже, чем у сертификации.

### F8 — P2: search с max-chaos всё равно переписывает платные sockets

**Путь:** `poe-db/scripts/design-search.mjs:205` выключает allowUnpriced при заданном maxChaos. Но evaluate всегда вызывает `normaliseChanges` (`:194`), а та в `:177`–`:181` переписывает sockets всех retained skill groups через physicalSocketPlans, независимо от домена хода и maxChaos. Report `:221` обещает, что paid candidates omitted.

**Сценарий:** tree/mastery ход на импортированном XML с цветами или Links, отличными от групп, автоматически перекрашивает/перелинковывает Item. Проверки стоимости этой операции и availability результата отсутствуют. Даже корректный XML может иметь лишние свободные sockets, которые нормализация удалит.

**Последствие:** ограничение на платные изменения обходится не пулом item moves, а нормализатором. Report не заявляет полный within_budget, но объяснение режима поиска неверно, а результат может требовать покупок.

**Уверенность:** высокая. При изначально полностью совпадающих sockets изменений может не быть. В local search итоговый ledger обычно блокирует новый hash; это существенная действующая защита.

### F9 — P2: manifest смешивает активное оружие и swap equipment

**Путь:** `poe-db/scripts/analysis-candidates.mjs:191`–`:193` читает все Slot активного ItemSet, игнорируя `useSecondWeaponSet` и shown/inactive. PoB сохраняет оба набора Slot (`poe-db/vendor/pob/src/Classes/ItemsTab.lua:1452`–`:1456`). `price-ledger.mjs:11` считает каждый такой Slot обязательным item, хотя limitation `:14` обещает active sets only/alternates omitted.

**Сценарий:** XML содержит неиспользуемое swap оружие. Его quote требуется для текущего комплекта, может увеличить сумму или сделать бюджет unknown. Если один и тот же item ID используется в альтернативных позициях, различие между покупкой одного объекта и двух одновременных copies тоже теряется.

**Последствие:** ложный over_budget/unconfirmed и риск двойного счёта альтернатив. Это не доказанный недосчёт активных Items.

**Уверенность:** высокая. Для билда, реально использующего weapon swap, обе покупки могут быть обязательны; нужна явная модель зависимости сценариев, а не безусловное исключение всех Swap Slot.

## Отдельно: ограничения моделей и сигналы, не объявленные доказанными регрессиями

- **Craft target шире точного варианта.** `design-acquisition.mjs:49` требует tier/type, но не конкретные roll values; `craft-estimate.mjs:25` это явно оговаривает. Цена базы отсутствует (`start_cost:null`), о чём есть `acquisition_cost_included:false`. Не использовать стоимость этих попыток как стоимость готового предмета. Для цели S3 это непокрытая область, а не скрытая exact цена.
- **Bench в обычных маршрутах прибавляется арифметически.** `craft-estimate.mjs:110`–`:125` добавляет recipe cost к успешным natural targets, не проверяя свободные prefixes/suffixes и группы у каждого фактического результата. Случайные лишние affixes могут помешать финишу. Специальный bench_finish, напротив, моделирует действия/room/target (`experiments/craft-lab/v2/routes.mjs:153`–`:178`). Нужна маркировка «natural target + условная стоимость bench», либо единый симулируемый финиш; это не достаточное доказательство цены маршрута полного предмета.
- **Маршрут best имеет ограниченную область.** `craft-estimate.mjs:199` исключает unknown/not_estimable маршруты из условия comparable. Поэтому best означает лучший среди успешно оценённых, а не доказанный лучший среди всех предложенных; текст `:189` сейчас обещает больше. Нулевая успешность конечной выборки не доказывает невозможность.
- **Свежесть craft currency weaker, чем ledger.** `craft-estimate.mjs:60` проверяет exact и finite, но `prices-model.mjs:92` оставляет stale snapshot exact с warning. Предупреждение не переносится в toChaos basis. Это риск stale estimated стоимости; прямого within_budget нет.
- **item-builder:** ranges, pool/ilvl, groups, prefix/suffix и crafted limit проверяются (`item-builder.mjs:126`, `:209`–`:246`), defaults max являются выбранными rolls. Но произвольные non-base implicits получают warning (`:190`), а не source-compatibility validation: допустимы несколько implicits одной Eldritch стороны либо их сочетание с Influence. Craft Lab имеет дополнительные запреты (`experiments/craft-lab/v2/item.mjs:87`, `:115`–`:117`), но builder не строит их единый контракт. Не считать `legal:true` доказательством происхождения implicits; сам SCOPE ограничивает обещание pool legality. Рекомендуется отдельный acquisition status вместо расширения смысла legal без покрытия.
- **Availability:** Wiki `source_asserted_obtainable` содержит `independently_verified:false` (`scripts/build.mjs:140`); Unique candidate pool фильтрует этот статус (`analysis-candidates.mjs:351`). `released_in_client` у Gems — лишь eligibility, а не доказательство league acquisition. Независимая availability уже отмечена omitted; её отсутствие само по себе здесь не названо новым багом.
- **Jewels/Clusters:** manifest включает tree jewels; nested Cluster state намеренно unknown (`design-state.mjs:43`–`:44`) и поэтому не certified. Широкая стратегия/оптимальность дерева не проверялась. Ошибку node-point accounting без runtime evidence не заявляю.

## Что уже защищено и что происходит после мутаций

Обычное изменение item text, Links/colors внутри текста либо gem name/level/quality меняет component hash и требует нового quote (`price-ledger.mjs:11`–`:13`). State mutation инвалидирует все checks (`design-state.mjs:18`–`:25`). Local search финализирует завершённые состояния, а не наследует их ledger (`design-local-search.mjs:69`–`:73`). Полные item operations включаются одной строкой, а не суммой базы и повторного craft fee. Chaos/Divine в ledger сводятся только через датированный, подтверждённый FX с совпадающим рынком (`price-ledger.mjs:37`–`:38`); estimated не получает within_budget (`:48`). Нетронутый draft не проходит availability.

Обычный generate повторно проверяет complete kit при денежном бюджете (`design-generate.mjs:1041`–`:1043`). Job вызывает assertSupportedCriteria (`design-jobs.mjs:46`), затем тот же generate. Partial ветка обычного generate выдаёт пустой итоговый front и явно budget unconfirmed для verified_exports (`design-generate.mjs:1118`–`:1126`). Из этих веток не найден доказанный автоматический обход полного monetary gate. `front_partial`, `passed` архитектуры и `verified_export` нельзя трактовать как бюджетную сертификацию.

Исключения к сохранению доказательств: потерянные XML ModRange (F1), платформенный fallback (F2), подмена области exact в draft (F5). Возможность внешней правки сохранённых XML/quotes во время job и повторного использования out/checkpoint по иному запросу требует отдельной проверки привязки входов; доказанного сценария повторной сертификации старого результата в этом аудите не устанавливалось.

## Один следующий крупный пакет: единый контракт достижимого и оплаченного комплекта

**Приоритет 1 — identity/context/evidence.** Ввести canonical delivered-component identity из Item XML semantics: эффективные ModRange/variant selections, sockets, corruption, implicits, enchants, Influence/fracture; для Gems — идентичность и состояние покупки. Request market context должен иметь приоритет и проверку конфликтов во всех входах. Существующие quotes требуют явного versioned перехода: новые hashes не должны молча наследовать подтверждение старого формата. Разделить market_reference, acquisition evidence, structural legality и exact delivered quote; не копировать includes и exact из агрегатной цены. Исправить F1/F2/F5 прежде любой новой сквозной сертификации.

**Приоритет 2 — один gate для всех путей.** Включить structural fail/unknown и физический socket allocation в finalize/state; price/availability не могут погасить доказанное противоречие. Validate должен описывать связи gems → linked sockets → item variant → стоимость операций и Enlighten dependency. Непокрытые Influence/fracture/corruption/implicit источники оставлять unknown, а не запрещать все такие Items. Применять тот же gate в generate, local/plans, jobs и финальном экспорте; search с maxChaos должен либо сохранять sockets, либо требовать оплаченный acquisition delta.

**Приоритет 3 — полный состав и восстановление.** Отдельно задать активные, сценарно обязательные и omitted swap компоненты, количество copies и обязательные Jewels/Clusters. Выгружать quote actions для всех unknown reasons. Fracture отражать на уровне mod. Bench маршруты доводить реальными действиями или маркировать стоимость как неполную. Не добавлять операции повторно к цене delivered item. Best craft route ограничить явно сравнимым подмножеством и переносить freshness/coverage в вывод.

Это один пакет целостности результата, без расширения поиска дерева, новых рынков/API и массовых прогонов. Сначала негативные сценарии и контракт, затем подключение всех вызывающих путей; не ослаблять gates ради наполнения фронта.

## Минимальные будущие проверки реализации

Запускать после снятия freeze отдельным поручением; сейчас ничего из списка не запускалось.

1. **Identity:** два минимальных XML с тем же ranged text и разным ModRange должны давать разные quote identity; отдельно effective variant selection. Неизменный semantic variant не должен требовать новый quote только из-за форматирования XML. Нужен один целевой PoB replay для подтверждения различия roll.
2. **Market parity:** request другой платформы + pc quotes должны одинаково блокироваться direct finalize, local plans/search, обычным generate и job; explicit CLI/request conflict — ошибка. Context draft/reference/cache совпадает с источником.
3. **Links/colors/dependencies:** шесть раздельных sockets с шестью gems в одной группе, неверные цвета и Enlighten без нужного Link должны fail/unknown до certified; корректное соответствие проходит. Мутация aura/group пересчитывает sockets и цену изменённых Items/Gems.
4. **Legality versus imported evidence:** above-ilvl/лишний prefix с формально exact quote не certified; непокрытый, но не опровергнутый Influence/corruption остаётся unknown. Два mods одной группы и два bench без multimod не должны стать структурно подтверждёнными только из-за цены.
5. **Draft:** обычный Unique reference не становится exact quote 6-Link/особого roll/corruption; Cluster base reference не покрывает notables. Одного изменения availability недостаточно для подтверждения цены/operations.
6. **Completeness/recovery:** stale quote, неверные includes/FX и неподтверждённая availability появляются в quote actions; estimated/unknown никогда within_budget. Один delivered craft fee учитывается один раз; Gems и обязательные Jewels/Clusters — по фактическому количеству. Swap fixture проверяет active/required/omitted и одну против двух copies.
7. **Mutation/search/partial:** при maxChaos tree-only ход не меняет sockets без оплаченного delta; смена Item/ModRange/Enlighten инвалидирует соответствующие quotes. Проверить один остановленный job до monetary finalization: verified_export/front_partial не становятся certified или within_budget.
8. **Craft boundary:** fractured mod marker без header исключает обычную acquisition-модель либо обрабатывается явно; bench finish требует room и совместимость; stale Currency не маскируется; unknown маршрут не превращает best в доказанно лучший среди всех.

Для большинства негативных cases достаточно unit-level manifest/ledger/gate fixtures и точечных существующих tests. PoB нужен только там, где проверяется семантика XML/Links/reservation; большой benchmark, сеть и полный test suite для этого пакета не являются минимально необходимыми.

## Непроверенное

Не проверялись фактические listings, экономика, цена/доступность конкретной комбинации, игровые способы получения и случайные исходы крафта. Не создавались демонстрационные builds и не получались новые численные расчёты. Не подтверждались поведение вложенных Clusters, альтернативные конфигурации всех классов и полное покрытие текущих tests. Статические находки требуют минимальных воспроизводящих fixtures перед реализацией; сохранённые SYNTHETIC примеры и прежние pass tests не выданы за новые рыночные либо игровые доказательства.

## Продолжение реализации — 26.11.2026

По новому поручению подготовлен связанный пакет для **всех F1–F9**, но только в ignored staging: [README и порядок интеграции](../../../../research/lab/feasibility-fix-staging-20261126/README.md), [manifest исходных/proposed SHA](../../../../research/lab/feasibility-fix-staging-20261126/manifest.json). Это **не live-исправления и не проверенный релиз**.

Подготовлено 23 изменённых/новых файла: 13 собственных scripts/helpers, 5 shared integration proposals и 5 tests. Отдельные артефакты: [owned.patch](../../../../research/lab/feasibility-fix-staging-20261126/owned.patch), [integration.patch](../../../../research/lab/feasibility-fix-staging-20261126/integration.patch), [tests.patch](../../../../research/lab/feasibility-fix-staging-20261126/tests.patch). Копии исходников и полные proposed файлы сохранены рядом. Shared patch затрагивает design-search/local-search/generate/jobs/blueprint и требует сведения после явного завершения соседнего search-чата; автоматически его применять нельзя.

Пакет включает identity/evidence v2 без молчаливой миграции старых quotes, проверку конфликтов рынка, отдельную область market reference, физические Links/colors и Gems/Enlighten dependencies, structural fail/unknown, copies и scenario-required/omitted swaps, quote/feasibility recovery actions, fracture и симулируемый bench finish, свежесть currency и честную область craft best. Cached/partial delivery получает отдельный gate; наличие метрик или export replay не заменяет бюджет/availability. Canonical binding сохраняет XML ModRange/selector semantics консервативно; полная эквивалентность разных legacy representations одному effective PoB предмету ещё не доказана и требует короткого fixture.

Во время подготовки watcher продолжал показывать `waiting/source_freeze:true`; последняя просмотренная точка — 440 ablation reports. Исходные SHA всех 22 сохранённых existing files совпали с live при упаковке; live scripts/ui/data не менялись. Это проверка неизменности источника, **не тест реализации**. Proposed модули не исполнялись; syntax checks, tests и PoB отложены до безопасной границы. Выполнялись только text-only helpers подготовки/упаковки. Operation lock, UI/automation, процессы, обучение, общие журналы и чужие файлы не изменялись; commit/push не выполнялись.

Следующий шаг: подтвердить фактическое завершение pipeline/evaluation/guarded acceptance и `source_freeze:false`, отсутствие active jobs; сохранить состояние automation/очереди/supervisor, сверить SHA и завершение соседней сессии, свести patches, затем выполнить `node --check`, новые компактные unit negatives и один короткий pinned-PoB fixture. Точный порядок, ограничения, contract v2 и готовая запись для мастера сохранены в staging README. До этих проверок F1–F9 остаются открытыми на live.

## Live-интеграция пакета 25 — 26.11.2026

**Статус: LIVE, целевые проверки пройдены.** Предыдущий раздел описывает историческую подготовку во время freeze. После terminal rejected/source_freeze=false завершившегося обучения исходные SHA всех 22 existing files совпали. Источники, данные и результаты repair/evaluation не переписывались, активная модель сохранена. Старый staged search patch не применялся. Файлы owned/integration/tests внедрены, затем исправлены ошибки, выявленные syntax и содержательной проверкой; исходные staging patches теперь исторические и повторно применяться не должны.

### Что фактически закрыто

| Находка | Проверенный результат |
|---|---|
| F1 | XML Item selectors/ModRange участвуют в identity v2; indentation/Item id не участвуют. Pinned PoB на одинаковом ranged text с разным ModRange даёт разный Life и разный variant. |
| F2 | Request/CLI/quote league/platform и Chaos budget согласуются одним контрактом. Direct finalize, local и job отклоняют конфликт до расчётов. Explicit league больше не отвергается лишь из-за отсутствия общей league availability. |
| F3 | Физические linked components/colors и размещение Gem groups проверяются по Item sockets и pinned Gem colors; capacity переиспользует Craft Lab maxSockets. Enlighten требует той же физической группы. Неизвестные схемы остаются unknown. |
| F4 | Known rare ilvl/affix/group/bench failures входят в общий state/gate независимо от цены. Structural status отделён от acquisition coverage: легальный fracture/Influence не объявляется невозможным лишь из-за непокрытой craft-модели. |
| F5 | Snapshot exact имеет scope snapshot_variant; delivered market reference — estimated/unknown. Draft quotes пусты. Новая цена требует отдельного price_evidence; availability не подтверждает её автоматически. |
| F6 | Все неизвестные quotes получают действия с причинами; structural/socket gaps вынесены в feasibility_actions. Old v1 evidence имеет явный переход new_evidence_required, без автоматической подмены hashes. |
| F7 | Per-mod fractured сохранён; обычный normal-base craft estimate такой acquisition не рассчитывает. Его acquisition остаётся unknown до отдельного recorded evidence, structural fail/unknown проверяется независимо. |
| F8 | NormaliseChanges в monetary search не меняет sockets; tree-only ход сохраняет свободные sockets, а требующий relink/recolor вариант блокируется без подтверждённого пути. |
| F9 | Inactive weapon sets и нераспределённые tree Jewels перечислены omitted; required sets явные; одна copy в альтернативных sets не оплачивается повторно, Ring 1/2 требуют две simultaneous copies. Дополнительный weapon scenario до replay остаётся unknown. |

Bench finish теперь выполняется штатными Craft Lab действиями, без арифметического surcharge: проверены расходы recipe currency и отсутствие двойного счёта. Stale Currency оставляет Chaos unknown; best не заявляется, если хотя бы один предложенный route не оценён сопоставимо. Targets по-прежнему type/tier, не exact rolls; base cost может быть omitted. Эти estimates не становятся delivered quotes.

`deliveryGate` един для finalizer и generate/local/job paths. Cached final result повторно связывается с фактическим XML/state и текущей датой quote. Local checkpoint привязан к request, XML, plans и quotes; job хранит input XML hashes. Partial/verified export не получает итоговую certification. Положительный SYNTHETIC fixture проходит direct/local/durable-job delivery, а тот же fixture с одним доступным расчётом возвращает partial без selected/certified.

### Доказательства проверки

- Syntax: 23 изменённых/новых mjs, все прошли `node --check`. Первый syntax check нашёл пропущенную скобку staged market reference; исправлено до дальнейших проверок.
- `feasibility-budget.test.mjs` и `feasibility-pob.test.mjs`: финально **11/11 pass**. PoB fixtures проверили ModRange/output identity, отсутствие unparsed Item mods, applied supports/config diagnostics, physical Links и positive/negative direct/local/job parity, monetary socket preservation и partial gate.
- `price-ledger`, `design-acquisition`, `craft-estimate`, `item-builder`: **20/20 pass** в целевом regression-прогоне.
- `design-state-export`, `local-packages`, `design-jobs`: **11/11 pass** в целевом regression-прогоне.
- Дополнительный targeted craft case: **1/1 pass**, bench finish симулируется и stale Currency не даёт Chaos estimate.
- Итого 43 уникальные проверки в отдельных прогонах, не полный suite и не benchmark. После уточнений финансового/structural контракта новые 11 checks повторены и прошли. Рыночные запросы и игровые тесты не выполнялись.
- Два локальных skill paragraphs обновлены под evidence v2 и ссылаются на LOCAL-PRICES. Frontmatter сохранён и ссылка проверена. Python quick_validate недоступен (в окружении только Windows alias); новых frontmatter, scripts и invocation policy в skills не добавлялось.

### Shared contracts для следующей search-интеграции

Сводить следующий пакет поверх live кода, не копировать старые staged shared файлы целиком. `agent.mjs`, tree search strategy, merger/dedup/stress/point redistribution из соседнего пакета здесь не внедрялись.

| Shared file | SHA256 после интеграции | Контракт |
|---|---|---|
| `poe-db/scripts/design-search.mjs` | `11a0b0b8cb2fef5dbdc6b5323c9df94ecab8b724f4789d16222f458686175e74` | `normaliseChanges(file,changes,gems,{preservePhysicalSockets=false})`; search с maxChaos передаёт true. Сохранить эту защиту при новом merger/dedup. |
| `poe-db/scripts/design-local-search.mjs` | `472a54b86450c76490012894439d2cb3d8553172b9d20b5e11ed414870499231` | Known failed state check не входит в beam как admissible; финальная стоимость через finalizeKits. |
| `poe-db/scripts/design-generate.mjs` | `2b94bdd280abd17278ba561dfb82c5ab2ca8f98a198e4a6415965416fb2a7654` | Общие market/budget/delivery checks, bound cached XML/state, input-bound local checkpoint, нет итогового certified у partial. Не заменять ручным status=passed по одному DPS/export. |
| `poe-db/scripts/design-jobs.mjs` | `b9766fb318e50a0af8aa24a0fc35f5779eb6c375e0471163a0f490784f12751f` | Market preflight; input_bindings для local_base_xml и отказ продолжать изменённый/legacy-unbound local job. |
| `poe-db/scripts/design-blueprint.mjs` | `5e0b3ec1bbce4e9b0ae8af0c456ee3d48b1de7cdb30aa57ee982824ef0ae43bb` | League — явное ограничение рынка; само по себе не acquisition evidence. |

Новые общие модули: delivered-identity, market-context (включая chaosBudget), physical-sockets и build-feasibility. ReadBuild дополнительно отдаёт item_records/item_identities, slot/jewel item IDs и use_second_weapon_set; прежние slots/groups/jewels сохранены. `deliveryGate({state,ledger,request,failures,partial})` возвращает admissible/eligible/certified/within_budget и unknown/failed checks. Не подменять unknown статусом pass в новых callers. Low/high quote — общая цена quantity, не unit price. Операции не прибавлять повторно к delivered стоимости.

### Практические ограничения

Canonical identity консервативно хранит XML input semantics; все возможные legacy representations не нормализованы к одному effective PoB Item. Это может запросить лишнее подтверждение, но не позволяет наследовать стоимость другого roll. Multi-group toggle arrangements, специальные socket overrides, вложенные Clusters и дополнительные weapon-set scenarios без воспроизведения остаются unknown. Реальные availability/listings, валюта, независимое acquisition и поведение в игре не установлены. Certification здесь условна по pinned PoB и записанным пользовательским доказательствам, а не гарантия наличия предмета на рынке.

### Финал эксплуатации

После перерыва listener отсутствовал. Штатный hidden supervisor запущен заново; HTTP listener 4317 проверен, automation восстановлена в исходное enabled=true, pending=0, active runs=0. Очередь сохранена; before/after snapshots — `research/lab/ui/checks/feasibility-budget-20261126/`. Чужие PoB hosts не завершались. Обучение осталось terminal rejected/source_freeze=false, активная модель прежняя. Shared SHA сверены по текущим bytes; следующий шаг — сведение search-пакета поверх этого коммита. Staging patches повторно не применять.
