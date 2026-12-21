# Прогресс SYSTEM-ROADMAP

Новые записи сверху. Записи до 27.11.2026 — [archive/SYSTEM-PROGRESS-journal-20261127.md](archive/SYSTEM-PROGRESS-journal-20261127.md) и [archive/SYSTEM-PROGRESS-journal-20261125.md](archive/SYSTEM-PROGRESS-journal-20261125.md).

## 21.12.2026 — защита joint package от отката обороны

`assessPackage` теперь сохраняет baseline для EHP, Life, Energy Shield, максимальных входящих ударов, Spell Suppression и Block. При обычном `balanced` package с падением известной защитной метрики отклоняется. Явный приоритет `boss_dps` сохраняет возможность принять такой компромисс. Добавлены unit-проверки для обоих режимов.

После изменения полный набор прошёл 766/766. `doctor --deep` и существующие проверки component search остаются зелёными.

## 21.12.2026 — цели по компонентам и совместные пробы

Исходный HEAD d2c49d5. Контракт, CLI и ограничения описаны в [COMPONENT-SEARCH.md](COMPONENT-SEARCH.md). Частные входы и результаты находятся в `research/lab/objectives-v1/`. Отсутствовавшие материалы vigour95 не считались воспроизведёнными. На восстановленном запросе один маршрут до изменений и три после. Гипотеза H-035 подтвердилась по числу проверенных состояний с оплаченными навыками, 6 → 8 на шести задачах. Доля выполнивших числовые требования задач не выросла.

Пять дополнительных запросов без seed и подсказок, 300/24. Обе версии получили пять прототипов и прошли зафиксированные числовые минимумы во внешнем replay. Компонентный DPS вырос во всех пяти случаях. EHP снизился в четырёх. Число неизвестных позиций цены выросло с 88 до 90. Суммарно 1456 → 1426 логических расчётов generation. Повторный запуск дал идентичные SHA-256 всех пяти основных XML. Замеры времени зависят от кэша. Это исследовательская серия, H1c не закрыта.

H-036 показала два расхода в одном Channel / Trigger link. H-037 и H-039 проверили четыре состояния оборудования и затем совместную замену оружия, суффикса и состояния экипировки. H-040 опровергла достаточность перестановки одного суффикса в конкретном комплекте. Цены, постоянная активность временных усилений, воспроизводимость редких предметов и переносимость на другие семейства требуют отдельной проверки.

Итоговый корневой набор прошёл 793/793, включая 19 новых тестов. Отдельный smoke Ground Slam 200/24/30 дал replay и request_fit 1/1, certified 0, robustness not_checked. Полное табло в этот опыт не входит. В ходе разработки сквозной smoke выявил ошибку области видимости оценщика Aura, она исправлена до повторных парных измерений.

## 21.12.2026 — H1b и два повторных замера

В `research/lab/project-review/heldout-20261221-h1b/` сохранены manifest, requests, forecast до запуска и scorecard. На ce8d467 при 600/24/30 без seed прошли Ice Shot of Penetration, Creeping Frost of Floes и Summon Raging Spirit of Enormity. После прерывания четыре задачи выполнены в соседнем каталоге с суффиксом `-rerun`. Независимый результат 3/5.

В `-repair1` Lacerate прошёл с Despot Axe без неразобранного Maim. Для Exsanguinate of Transmission попытка переноса регенерации в ES оставила −581 Life/s. Маршрутизация дефицита в Life дала +64.8/s в `-repair2`, с предупреждением об отсутствующем Amulet anoint. Целевые тесты 12/12, корневой набор 773/773.

У пяти полученных пакетов совпали XML и robustness hash, replay, round trip и обязательные сценарии прошли. Цены unconfirmed, сертификаций 0. Uptime Flasks неизвестен. Stasis провален у всех кроме Ice Shot, Smothering у Exsanguinate и SRS. Это условные расчёты PoB. Для независимой приёмки нужен H1c.

## 21.12.2026 — аудит проекта и общий socket/resource repair

- Зафиксировано исходное состояние ветки `wp2-wp9-corpus-generator` на commit `57350c1`. `doctor --deep` прошёл (`ready: true`), bootstrap подтвердил PoE 3.30 / Softcore, PoB 2.68.1, snapshots `bf5a79128fcb29d2` и `dee8dc5b9a88dc07`. Основной build `main` и глобальные настройки не менялись.
- Полный regression после правок зелёный: **743/743**. Targeted socket/screen/architecture tests — **12/12**. Добавлены проверки предупреждений `too many gems`/`no sockets` и scratch architecture repair для unique, запрещающего sockets.
- Исправлено: `screenResourceFailure` теперь отбрасывает физические socket/payment warnings на screening. `architectureRepairPlans` запускается для scratch и seed, а socket issues из feasibility становятся repair inputs даже когда item legality сама по себе pass. Self-degen Life теперь получает recovery plans с Hearty, Vitality и life-regeneration intents.
- End-to-end RF smoke на исходном frozen request сохранён в `research/lab/project-review/repair-20261221-rf9`. Socket replacement был предложен и проверен новым PoB run, но prototype остался `rejected`: life balance улучшился с примерно `-992/s` до `-7/s`, delivery gate не прошёл. Это частичный repair result, не certification и не request-fit pass.
- H1 остаётся открытым. Следующий измеряемый шаг — отдельный H1b manifest и прогнозы до запуска, затем проверка melee screening и достижимости полноценного self-degen repair. Unknown и conditional resource evidence не объявлялись pass.

## 21.12.2026 — held-out run3 и regression closure

- До запуска записан прогноз для всех пяти замороженных задач в `research/lab/project-review/heldout-20261220-run3/forecast.json`. Run3 выполнен на commit `587cf50` без изменения manifest, с level 95, T16, minimum life 4000, generation 600, refinement 24, robustness 30 и seed none.
- Run3 дал 3/5 replay-valid и request-fit. Ball Lightning of Orbiting, Summon Holy Relic of Conviction и Viper Strike of the Mamba прошли mandatory robustness. Viper сохранил stress fail `boss:uber`, а Ball Lightning и Holy Relic — `map_mod:stasis`. Righteous Fire повторил `requirements_unmet`, `item_forbids_sockets` и utility payment fail. Dual Strike повторил `screen_dps: 0`, `viable: 0` после 4 расчётов. Успешные XML совпали с run2 по `xml_sha256` и `applied_supports`.
- Перед финальной выдачей проверены `engine_warnings`, `unparsed_item_modifiers`, `applied_supports`, scenario config, robustness и delivery gate. У успешных baseline engine warnings пусты, socket export failures пусты, но utility flask automation остаётся unknown и unparsed lines сохранены. No-prototype задачи не получили robustness или delivery gate, что не превращается в pass.
- Private wave5 draft переименован с `.test.mjs` на `.draft.mjs` только для исключения отсутствующей private dependency из test discovery. Root `node --test` зелёный 769/769. Targeted workflow/resource/socket/robustness/seed tests зелёные 44/44. `doctor --deep` зелёный (`ready: true`). Production semantics не менялись.
- H1 не достиг 4/5. H2 и H4 не начинались. Для следующего независимого H1b предложены Ice Shot of Penetration, Creeping Frost of Floes, Lacerate, Exsanguinate и Summon Raging Spirit of Enormity. Следующий измеряемый шаг — заморозить этот manifest и прогнозы, затем исправить общий screening/repair defect и провести один новый held-out run.

## 20.12.2026 — held-out generalization audit

- Выполнен замороженный прогон пяти независимых задач из `research/lab/project-review/heldout-20261220.json` на коде без изменений после фиксации плана. Условия: level 95, T16, minimum life 4000, generation 600, refinement 24, robustness 30, seed none.
- Ball Lightning of Orbiting, Summon Holy Relic of Conviction и Viper Strike of the Mamba дали replay-valid package, request-fit pass и robustness pass.
- Righteous Fire нашёл generation prototype, но выдача отклонена по `item_forbids_sockets` и resource payment fail. Dual Strike of Ambidexterity не получил viable candidate после 4 расчётов.
- Итог 3/5 replay-valid и request-fit. Критерий held-out 4/5 не выполнен. Следующий технический приоритет — ранний screening melee-кандидатов и обязательный repair sockets/resources до выбора prototype. Артефакты находятся в `research/lab/project-review/heldout-20261220-run2`.

## 20.12.2026 — post-generation optimization и progression delivery

- Сохранён commit `d5bb41b` как базовая точка B2a после полного набора 736/736 тестов.
- В request добавлен явный `optimization` contract. Ограничены metric, rounds, keep, phases, max_swaps, limit, min_gain и max_chaos. Workflow при `optimization.enabled` сохраняет отдельный `optimization/optimized.xml` и PoB report. XML не становится выбранным автоматически. Для сертификации требуется новый workflow и robustness.
- `design deliver` получил `--progression`, `--progression-plan` и `--progression-stages`. Пакет сохраняет `progression.json` и `progression.md`. Plan mode строит только stage/encounter definitions, full mode запускает `analyzeProgression` через закреплённый PoB.
- Проверка CLI на `poe-db/fixtures/fireball-control.xml` создала оба progression-файла в plan mode. Целевые тесты design/design-deliver прошли 23/23 после правок. Полный регрессионный набор после этого пакета ещё не запущен.

## 20.12.2026 — mechanics snapshot refreshed

- `node poe-db/scripts/agent.mjs mechanic build` regenerated the tracked mechanics source manifest and summary after the pinned `reference-store.mjs` hash drifted. `node poe-db/scripts/agent.mjs doctor --deep` now passes all checks. This is a data snapshot refresh only and does not change the mechanics catalog.

## 20.12.2026 — four-task acceptance smoke

- Offline `scoreboard run` on `jugg-ground-slam`, `necro-srs`, `occultist-essence-drain` and `saboteur-explosive-trap` completed in 2.03 minutes with 2,453 PoB calculations. Replay validity was 4/4, request-fit was 3 pass and 1 unknown on the budget, robustness was not checked, and certification was 0/4. Median yardstick ratio was 0.674. The artifact is `research/lab/acceptance-20261220-smoke/scoreboard.json`. This is a smoke measurement, not a full 10-task acceptance or proof of best-in-world strength.

## 20.12.2026 — workflow delivery integration

- `design workflow --deliver` now packages the exact workflow prototype into `<out>/delivery` through the same delivery function used by `design deliver`. The report records delivery status, files and step results. Request progression settings are forwarded, and no package is created when workflow has no verified prototype.
- Added `deliverWorkflowResult` coverage for exact XML binding and progression forwarding. Targeted workflow, delivery and design tests pass 33/33. Full regression is still required after this code change.
- Full regression after the integration passes 739/739. A real Juggernaut Ground Slam request with `--deliver` produced a ready package with verified PoB round trip, encounters, ledger, legality and `guide-RU.md`. Prices remain `unconfirmed` because no dated market quotes were supplied. Artifact report: `research/lab/acceptance-20261220-deliver-smoke/report.json`.

## 20.12.2026 — optimizer gate smoke

- A real Ground Slam prototype was optimized with one bounded tree phase and two candidate slots. One swap applied, PoB export was valid, DPS changed 0%, EHP +2.8%, weakest max hit +36.1%, mana sustain 7.2 → 66.6. Workflow now writes `optimization/ledger.json` and `optimization/gate.json`.
- The optimized XML was `admissible: true` and `eligible: true`; its ledger remained `unconfirmed` with 18 unknown positions, so `certified: false`. A separate 27-calculation robustness run validated export but returned `not_checked` because the neutral request had no mandatory criteria. Artifact root: `research/lab/optimization-workflow-smoke/optimization/`.
- Full regression after optimizer gate changes passes 739/739. PoB figures remain conditional and this smoke does not establish an in-game improvement.

## 20.12.2026 — full ten-task scoreboard

- Current-code offline scoreboard completed with fingerprint `aef32a48d78a8b91d75110ef95ed9ece4f5134117e1091439bf6137014f232f2`, 6,150 calculations and 4.00 minutes. Replay validity is 10/10, request-fit is 9 pass and 1 unknown (`saboteur-explosive-trap:budget`), robustness is 3 pass and 7 not checked, certification is 0/10.
- Yardstick median ratio is 0.902, strong-reference median ratio is 0.453, and no task is below 0.25. Unknown acquisition positions total 184. `slayer-cyclone` retains a payment warning. Strength warnings are informational and concern the baseline comparison for `jugg-ground-slam` and `slayer-cyclone`.
- Artifact: `research/lab/acceptance-20261220-full/scoreboard.json`. This closes the ten-task smoke gate. Held-out five-task acceptance and in-game `observe` remain open.

## 20.12.2026 — повторный аудит и план рабочего состояния

- Повторно проверены `bootstrap`, `doctor --deep`, `project-review/check.mjs`, полный scoreboard artifact, delivery reports и optimizer gate. Инженерная база стабильна: 739/739 тестов, doctor ready, 10/10 replay-valid.
- Зафиксирован новый аудит `research/lab/project-review/review-20261220.md`. Основные блокеры перехода от прототипов к действительно рабочим сильным билдам — held-out контроль, обязательные robustness criteria, 184 unknown price positions, Cyclone payment warning, слабые yardsticks и отсутствие игровой проверки.
- Новый план H1–H7 добавлен в SYSTEM-ROADMAP и NEXT-SESSION. Следующее действие — выбрать и заморозить пять held-out задач, затем выполнить их на коде без настройки по результатам.
- Пять held-out задач выбраны и заморожены в `research/lab/project-review/heldout-20261220.json`. Набор покрывает spell hit, self-sustain DoT, minion poison, dual-wield melee и poison attack. До прогона набора код и policy не менять.

## Редакция 8 — аудит перед ускорением

Последнее сохранённое табло board-s10a использовало ту же модель, лимиты и задачи, что board-s9k, но другой корпус и код. Из 10 replay прошли 10, request_fit 9, certified 0. Семь robustness без критериев. На девяти совпадающих камнях медианы К3 по фиксированным знаменателям s9k составили 0.490 → 0.880, по s10a — 0.522 → 0.946. У 6 из 10 в s10a слабая группа сравнения. В Cyclone есть предупреждение о стоимости четырёх utility.

На трёх парах сохранённых XML одного запроса перестановка меняет победителя prototypeHandoff. В generation.prototypes[].metrics потеряно balanced. Восстановление оценки в памяти устраняет эффект для этих пар.

Прогноз до теста скорости — повторное выполнение на тёплом кэше можно ускорить за счёт устранения повторных операций без изменения набора проб. Проверяем профиль процессора, логические вызовы, результаты и XML. Ускорение холодного PoB измерять отдельно.

## 17.12.2026 — B2: уникальные предметы; качество корпуса; гайды

- **Итог** (`board-s9k` против `board-s6b`, private `gen-20261216/`, прогнозы — `forecast.md`): К1 10/10, медиана К3 0.4585 → **0.4575** (не выросла), минимум 0.315 → **0.323**. Holy Flame Totem 0.331 → **0.404** (398k → 796k DPS), Essence Drain 0.315 → 0.323, Champion 0.427 → 0.421, остальные 7 без изменений. `node --test` 726/726.
- Первая попытка (добор сопротивлений, перенос anoint; `board-s8`) дала нулевой эффект: все числа совпали с базовой линией.
- Найденные причины и правила:
  - Replica Dragonfang's Flight PoB собирает при запуске (`Special/Generated.lua`), статического текста нет → `gemUniqueRaw`/`gemUniqueTarget` строят его для основного камня. Его носят 60 из 775 билдов корпуса. Цена варианта по камню неизвестна (`gem_variant`), рыночной строкой не подтверждается;
  - Foulborn-подсказка пробуется как обычный предмет того же имени (`ordinaryName`);
  - предмет, поднимающий лимит curse (Anathema), оценивается вместе с curse, которые разрешает (`fillCurseSlots`); при фиксированном лимите anoint Whispers of Doom освобождается;
  - `payableUniques`: набор, который не окупают все меры маны вместе, возвращает один предмет (`giveBackUnique`); ремонт продолжается с этого расчёта;
  - `repairAttributes` не останавливается на шаге без изменений; повторные раунды ремонта маны пробуют 8 сильнейших мер.
- Essence Drain с одним Dragonfang давал 0.364 (`board-s9a`): проба Anathema и её возврат стоят ему силы. Открыто: оценивать набор с учётом стоимости маны до выбора.
- Медиана табло теперь среднее двух центральных (раньше нижнее: 0.427 вместо 0.4585).
- **Качество корпуса** (сомнение пользователя подтверждено): из 775 карточек родных 3.30 — 188 (3.29 — 337, 3.28 — 249). Из 749 с честным расчётом 355 имеют изъян: сопротивления стихий < 75 — 82, атрибуты — 43, мана — 135, EHP < 20k — 86, boss DPS < 300k (не миньоны) — 130. Holy Flame Totem — изъян у всех 4, Barrage — у единственного. Пересчёт К3 только по билдам без изъяна: Cyclone 0.47 → 0.37 (только 3.30: 0.26, 3 билда), Champion 0.43 → 0.34. Текущее мерило местами занижено.
- **Гайды 3.30** (чтение по просьбе пользователя, в корпус ничего не собрано): 5 гайдов Maxroll, обзоры guides-factory и poecurrency. Mobalytics и PoB Archives отвечают 403, Lootkeeper недоступен, YouTube не смотрели. DPS/EHP в гайдах не указаны.
- Отличия билдов 3.30 корпуса от прототипов: медиана 9 jewel (у прототипов 0–4), Watcher's Eye 50%, The Light of Meaning 42%, Forbidden Flesh/Flame ~35%; Automation 43% (генератор не ставит); медиана 5 уникальных в экипировке (у прототипов 0–2). В гайдах Spectre ради бонусов персонажу — у 4 из 5; в корпусе Raise Spectre у 11% не-миньонных билдов.

## 16.12.2026 — B1: мера решений слоёв (отрицательный результат) и защиты ресурсов

- Гипотеза B1: слои решают по сумме % DPS + % EHP, а К3 — √(DPS·EHP); перевод `layerGain.total` на 100·(ln DPS′/DPS + ln EHP′/EHP) (ранжирует как К3) уберёт перекос в оборону. Прогноз (до запуска): медиана 0.459 → 0.47–0.52, Skeletons поднимет DPS.
- Четыре полных табло (private `gen-20261216/board-s7…s7d`), по ходу найдены и исправлены ошибки ресурсов (см. ниже). Итог на лог-мере (`board-s7d`): valid 10/10, медиана **0.455** (было 0.459), минимум 0.269 (было 0.315); выросли Cyclone 0.51 → 0.53 и Explosive Trap 0.35 → 0.37, упали Essence Drain 0.315 → 0.273 и Holy Flame Totem 0.331 → 0.269 (больший дефицит маны к ремонту → дорогой ремонт); **Skeletons не изменился** — его перекос в EHP не от меры слоёв. Прогноз не подтверждён, мера возвращена к сумме (запись в комментарии `design-layers.mjs`).
- Оставленные исправления (каждое — найденная ошибка, проверено табло):
  - `layerBreaksCost` и `valueOf` видят стоимость в ES (`esSustainOf`): ремонт маны взял Eldritch Battery — мана +38.5/с, но ES −110.6/с и EHP −53%, задача отклонена `es_cost_not_sustained`;
  - anoint в ремонте маны (`design-mana.mjs`): поверх Whispers of Doom ставится только вместе со снятием группы второго curse — иначе 2 curse при лимите 1 (Holy Flame Totem в `board-s7b`);
  - попробован и снят порядок классов второго прохода ремонта «ближайший к закрытию первым»: на сумме он заменил одну меру (Inspiration, −18%) тремя (−44%) у Essence Drain.
- Проверка: `board-s7e` + повтор Essence Drain / Holy Flame Totem (`board-s7f-ed`) — все 10 задач совпадают с базовой линией `board-s6b` (медиана 0.459, минимум 0.315). Полный `node --test` 718/718.
- Вывод для B: перекос Skeletons (DPS 59k при EHP 1.63M) искать в выборе архитектуры или дерева, не в мере слоёв; следующий пункт — B2 (уникальные предметы).

## 16.12.2026 — этап A (редакция 7): базовая линия

- Полный `node --test`: 716/716 (71 с) до правок, 717/717 после.
- Табло `board-s6` (`36536bc`, 600+24+30, без семян; прогноз записан до запуска): valid 9/10, медиана К3 0.427 — прогноз 0.47–0.53 **не подтверждён**. Три регрессии от пакетов 16.12:
  - Skeletons отклонён: слой anoint заменил Whispers of Doom на Testudo → 2 curse при лимите 1;
  - Champion `fit fail`: robustness считала строку уникального пояса Ryslatha's Coil («Gain 50 Life when you Stun an Enemy») неразобранным аффиксом комплекта;
  - Ground Slam 1.73M → 1.12M: пакет второго curse занял слот anoint и оценивался против пустого anoint.
- Исправления:
  - слой anoint (`design-layers.mjs`) сравнивает пакет («Whispers of Doom + второй curse») с каждым обычным anoint без этой curse-группы и оставляет лучшее (`proto.curse_package`);
  - `design-uniques.mjs` не заменяет амулет, несущий пакет (`carriesCurseSlot`);
  - `design-robustness.mjs` передаёт неразобранные строки предметов UNIQUE в `summarise` как собственные строки предмета — так же, как генератор.
- **Базовая линия `board-s6b`** (прогноз: 10/10, Skeletons ≥ 1.0, медиана 0.45–0.52 — подтверждён): К1 **10/10** (request fit 9 pass, 1 unknown — бюджет Explosive Trap), К3 медиана **0.459**, минимум 0.315 (Essence Drain).
  | Задача | Boss DPS | EHP | К3 |
  |---|---|---|---|
  | Ground Slam | 1.12M | 33.3k | 1.09 |
  | Fireball | 1.26M | 68.4k | 0.43 |
  | SRS | 89k | 61.4k | 0.49 |
  | Barrage | 255k | 27.0k | 0.87 |
  | Cyclone | 2.29M | 40.8k | 0.51 |
  | Skeletons | 58.6k | 1.63M | 1.63 |
  | Essence Drain | 1.14M | 113k | 0.32 |
  | Holy Flame Totem | 398k | 104k | 0.33 |
  | Explosive Trap | 365k | 43.2k | 0.35 |
  | Champion (Boneshatter) | 638k | 24.2k | 0.43 |
- Ground Slam ниже 15.12 (1.23): пакет при честном сравнении остаётся (лучше 22 anoint); слой keystones теперь берёт Mind Over Matter (EHP 27.6k → 33.3k, DPS 1.73M → 1.12M) — это перекос меры «сумма %», этап B1.
- **К4** (`analyze coverage` по 10 прототипам, private `gen-20261216/coverage/`): пустые гнёзда камней — 23 находки (напр. Champion: 6 из 6 в Weapon 1), Pantheon не выбран — 10/10, пустые гнёзда jewel — 4, неизрасходованные очки — 2, пустой слот флакона — 1; проверки (не пробелы): без keystone 8, без eldritch implicit 7.
- **К7:** время на задачу в `board-s6` 42–309 с (≤ 5.2 мин; кэш PoB частично прогрет — нижняя оценка), всё табло 19.7 мин.
- Черновики волны 5 закрыты без подключения (файлы остаются в private `research/lab/wave5-20261209/`): A — аналитический крафт, заморожен планом; G — остаток генератора на семенах, семена выключены с 12.12; R — replay/certify табло, написан под код 09.12 (для проверки разделения кода в этапе E нужен заново, на текущем `scoreboard`).

## 16.12.2026 — резерв для аур: узлы дерева и поздний шаг

- Узлы reservation efficiency на дереве 3.30: Charisma 16%, Sovereignty 12%, Leader of the Pack 12%, Champion of the Cause 8%, Contemplative Meditation 8%, Presage (herald 20%); мастерия Mana 12%. Вручную на Holy Flame Totem (сверх бюджета): Anger + Charisma + Sovereignty (21 очко) — свободная мана −277 → 92, DPS 359k → 410k.
- Код: `RESERVE_NODES` в `design-utility.mjs`; генератор передаёт `reserveTree` — `regrowWith` с 2 и 3 ближайшими такими notable (очки берутся у узлов текстовых осей). Если Enlighten не хватает, 2 лучшие оставленные ауры пробуются на перевыращенном дереве.
- Ошибка порядка (v10): пакет в слое utility (Herald of Ash + Sovereignty, +11.6% DPS) съел свободную ману, и слой keystones потом не взял Mind Over Matter: 410k / 70.5k вместо 359k / 104k, К3 0.315 → 0.277. Поэтому пакеты вынесены в `probeReservePackages`: отдельный слой `reservation` после keystones, свой шаг бюджета `reservation` (min 4, 2% — из `reserve`, сумма долей прежняя); utility только передаёт оставленные ауры (`reserveCandidates`).
- Замер v11 (600, только генерация; прогноз записан до запуска — подтверждён): Holy Flame Totem — пакет −0.3% при MoM, не взят; MoM сохранён, **398k / 104k, К3 0.331** (было 0.315). Cyclone — Herald of Purity + Enlighten, 2.29M / 40.8k, К3 0.508. Fireball 0.425, Essence Drain 0.315 — ауры не помещаются (у Essence Drain — стоимость Life не покрыта).
- Медиана К3 по 10 задачам ≈ 0.49. Вывод: в этих прототипах резерв не главный рычаг; у Holy Flame Totem разрыв — уникальные предметы корпуса (×2.0) и heralds при большом пуле маны.

## 16.12.2026 — резерв для аур: Enlighten в группе аур

- Ауры стабильно отклонялись по резерву. В корпусе 3.30 Enlighten есть в 45% билдов (связан со всеми аурами), Arrogance — в 24%.
- Замер в PoB на прототипе Holy Flame Totem: Enlighten 3 только рядом с новой аурой почти ничего не даёт (Anger: −277 → −233 свободной маны); Arrogance переносит Anger на 100% Life; Enlighten в группе с Zealotry освобождает ~4%, этого хватает только для herald на 25% (Herald of Ash +14% DPS при 66 свободной маны).
- Код (`design-utility.mjs`): после жадного прохода до 2 раундов пакетов «невзятая аура (отклонённая или вытесненная в жадном проходе) + Enlighten в существующую группу аур», 6 кандидатов, подтверждение PoB, 12 расчётов в резерве; Arrogance не пробуется. В `skipped` — причина по каждому кандидату.
- Замер (600, только генерация, private `gen-20261216/v7…v9b`; прогнозы записаны до запуска): Cyclone берёт Herald of Purity + Enlighten (+13%), **2.29M / 40.8k, К3 0.51** (было 0.45). У Holy Flame Totem, Fireball, Essence Drain — отказ «reservation leaves too little mana»: после ауры свободной маны меньше стоимости каста (`ManaCost`), отказ честный. Прогноз «Holy Flame Totem возьмёт Herald of Ash» не подтверждён.
- Медиана К3 по 10 задачам ≈ 0.48 → ≈ 0.49 (Cyclone). Следующий рычаг резерва — reservation efficiency на дереве (mastery, Sovereignty) и в предметах: так ауры размещает корпус.

## 16.12.2026 — слабые задачи: второй curse

- Разбор: Essence Drain и Explosive Trap слабы только против мерила по похожим навыкам; против своих билдов корпуса ≈ 0.86 и ≈ 0.52. Настоящий разрыв — Holy Flame Totem и Fireball. Корпусный Holy Flame Totem (`1bcaf…`, 3.24M в честной конфигурации): несколько curse (Anathema + группа) ×1.64, heralds ×1.33, Searing Bond + RF ×1.25; вместе 1.17M против 411k у прототипа. Предметы корпуса на прототипе — ×2.03 (Amulet, Helmet, кольца; в основном уникальные).
- Код (`design-utility.mjs`): у всех прототипов лимит curse 1, одиночный второй curse ничего не даёт, поэтому пробуется пакет — anoint Whispers of Doom на амулет + каждый из 3 лучших невзятых curse, подтверждение PoB; поздний слой anoint может заменить anoint, если выгоднее. Под пакет резервируется 3 расчёта (без резерва бюджет utility кончался раньше: v5 — пакет только у 2 задач из 5).
- Замер (600, только генерация, private `gen-20261216/v5-*`, `v6-*`; прогноз записан до запуска):
  | Задача | Второй curse | Boss DPS | EHP | К3 |
  |---|---|---|---|---|
  | Fireball | Flammability | 783k → **1.26M** | 83.9k → 68.4k | 0.37 → 0.43 |
  | Cyclone (контроль) | Poacher's Mark | 2.09M → 2.03M | 35.7k → 40.8k | 0.45 → ≈0.48 |
  | Explosive Trap | Enfeeble | 327k → 365k | 40.7k → 43.2k | 0.32 → ≈0.35; цены не подтверждены |
  | Holy Flame Totem | Enfeeble | 411k → 373k | 88.8k → 97.8k | 0.31 → 0.31 |
  | Essence Drain | Enfeeble | 1.34M → 1.14M | 107k → 113k | 0.33 → 0.32 |
- Прогноз «Holy Flame Totem +15–40% DPS» не подтверждён: вторым curse выбран оборонительный Enfeeble (оценка — сумма % DPS и % EHP), а пакет занял место anoint As The Mountain. Медиана К3 по 10 задачам ≈ 0.47 → ≈ 0.48, порог 0.5 не взят.
- Остающиеся рычаги Holy Flame Totem: heralds и вторая аура упираются в резерв (нет Enlighten, Sovereignty и т. п.), уникальные предметы корпуса. Оценка слоёв суммой процентов тянет в оборону (Skeletons, Enfeeble).

## 16.12.2026 — полное табло после 5.3 и дегенерация в ресурсах

- Табло 10 задач (`79e48f9`, 600+24+30, только с нуля, 30 мин, private `gen-20261216/board-s5`; прогноз записан до запуска — подтверждён): **valid 9/10** (было 5), медиана К3 0.453 (было 0.36), ниже 0.25 — ни одной; вариант основного камня взят в 6 задачах.
- Отказ Ground Slam: Blood Rage (дегенерация 264/с) + Mind Over Matter — PoB берёт 40% дегенерации из маны (`NetManaRegen` −89.3). `resourceModel` (`analysis-core.mjs`) читал обычную регенерацию (+67.7/с), проверка выдачи — чистую (−37.9/с). Теперь при `TotalBuildDegen > 0` `resourceModel` берёт `Net*Regen` для маны, Life и ES — как `design-state.mjs`. Повтор задачи (`board-s5b`): passed, MoM не взят, 1.73M / 27.6k, К3 1.23.
- Итог по задачам (Ground Slam — из повтора на исправленном коде, остальные — `board-s5`; у остальных проверка выдачи уже считала чистую регенерацию):
  | Задача | Камень | Boss DPS | EHP | К3 (15.12 → 16.12) |
  |---|---|---|---|---|
  | Ground Slam / Juggernaut | of Earthshaking | 1.73M | 27.6k | 0.57 → 1.23 |
  | Fireball / Elementalist | Fireball | 783k | 83.9k | 0.28 → 0.37 |
  | SRS / Necromancer | SRS | 89k за миньона | 61.4k | 0.36 → 0.49 |
  | Barrage / Deadeye | Barrage | 313k | 22.5k | — → 0.88 (слабое) |
  | Cyclone / Slayer | of Tumult | 2.09M | 35.7k | 0.16 → 0.45 |
  | Skeletons / Guardian | Skeletons | 59k за миньона | 1.63M | — → 1.63 |
  | Essence Drain / Occultist | of Desperation | 1.34M | 107k | — → 0.33 (слабое) |
  | Holy Flame Totem / Hierophant | of Ire | 411k | 88.8k | — → 0.31 (слабое) |
  | Explosive Trap / Saboteur (300c) | of Magnitude | 327k | 40.7k | — → 0.32 (слабое); бюджет не подтверждён |
  | Champion, навык на выбор | Boneshatter of Complex Trauma | 987k | 22.9k | 0.46 → 0.52 |
- Медиана К3 по 10 задачам ≈ 0.47; К3 «медиана ≥ 0.5» ещё не достигнут. Слабее всего Holy Flame Totem, Explosive Trap, Essence Drain (у всех трёх мерило слабое).
- Замечено: Skeletons — DPS 107k → 59k при EHP 1.63M (EHP определяется уклонением, оценка `balanced` тянет в оборону); у Explosive Trap цены rare не подтверждены.
- Тесты: `resource-assessment` и связанные 36/36; полный набор не запускался.

## 16.12.2026 — этап 5.3: transfigured-варианты и offensive utility

- **Варианты основного камня.** Первая попытка — варианты как отдельные архитектуры — провалилась: отсев 3 × 88 расчётов оставил лучшей 381/319, Cyclone of Tumult (1.26M / 56k) отклонён по атрибутам, у Essence Drain не починена мана (−138/с). Принято: `probeMainVariant` (`design-generate.mjs`) на готовом билде заменяет активный камень основной группы на каждый вариант (1 расчёт на вариант, бюджет шага `polish`) до доводки дерева и связки; берётся лучший с приростом ≥ 1% без новых требований и с оплачиваемым навыком. Слой `main_variant`, поле прототипа `main_variant_of`. `transfigured: false` / `design request --no-transfigured` — только названный камень; названный вариант всегда точный. Выбор кандидатов — по-прежнему точное имя.
- **Utility.** `utilityKind`: `warcry` (взаимоисключающий, пробуется и в паре с Autoexertion — она не считается кнопкой в `countButtons`) и `buff` (self-buff без резерва: Blood Rage, Berserk, Corrupting Fever, Plague Bearer; без Righteous Fire, Travel, Minion, Link).
- Замер (600 расчётов, только генерация, private `gen-20261216/v4-*`; прогноз v3 записан до запуска):
  | Задача | Boss DPS | EHP | Камень | К3 |
  |---|---|---|---|---|
  | Cyclone / Slayer | 1.00M → **2.09M** | 42.6k → 35.7k | Cyclone of Tumult (+55% на замене) | 0.253 → 0.453 (мерило Tumult; 0.333 против простого Cyclone) |
  | Essence Drain / Occultist | 783k → **1.34M** | 93.4k → 106.8k | Essence Drain of Desperation (+58%) | 0.237 → 0.331 (слабое мерило) |
- Utility взял: Cyclone — Blood Rage (+8.5%), Battlemage's Cry (+3.3%); Essence Drain — Ancestral Cry (+1.6%). Pride и Zealotry по-прежнему отклоняются по резерву.
- Прогноз v3: Cyclone 1.2–2.0M, EHP ≥ 40k — DPS подтверждён (2.09M), EHP нет (35.7k); Essence Drain 0.9–1.3× — превышен (1.71×), passed — подтверждено.
- Тесты: 119/119 по затронутым модулям (`design-transfigured.test.mjs` новый). Полное табло не запускалось; остальные 8 задач на новом коде не перемерены.

## 16.12.2026 — разбор разрыва Cyclone и Essence Drain с мерилом (этап 5.3)

- Cyclone / Slayer: мерило 5.37M boss DPS (корпусный Slayer `d3848…`, та же конфигурация, что у прототипа: разница только в сброшенных флагах и Pantheon) против 1.00M у прототипа. Замеры заменой на одной из сторон (T16 map boss, private `gen-20261216/`):
  | Опыт | Boss DPS |
  |---|---|
  | корпус как есть | 5.37M |
  | Cyclone of Tumult → Cyclone | 3.60M (×0.67) |
  | без offensive-слоя (Pride, Blood Rage, General's Cry + Autoexertion, Blood and Sand, Assassin's Mark) | 2.01M (×0.38) |
  | оба | 1.35M (×0.25) — почти прототип |
  | прототип: все rare корпуса вместо своих | ×0.80; только оружие ×1.11 |
  | прототип: Pulverise вместо Impale | ×0.85 |
  | прототип: Pride вместо Grace / Vulnerability вместо Enfeeble | ×1.20 (EHP ×0.87) / ×1.33 (EHP ×0.77) |
- Причины (общие, не одной задачи):
  1. **Transfigured-варианты.** 12 из 23 корпусных Cyclone — Tumult (медиана 8.1M против 2.9M у простого); на сравнённом билде Tumult даёт ×1.5. Генератор строит только названный камень. (Поправка: мерило `matchCards` варианты не смешивает — имя сравнивается точно; 5 своих билдов Slayer с простым Cyclone дают 1.3–57M, `d3848` — Tumult.)
  2. **Offensive utility вне пула.** `utilityKind` (`design-utility.mjs`) принимает reservation, curse/mark, guard, golem, banner, stance; warcry с exert и баффы с длительностью (Blood Rage, Berserk…) возвращают `null` и не пробуются. У прототипа весь слой оборонительный (Grace, Flesh and Stone, Enfeeble, Immortal Call, Stone Golem).
  3. Остаток ×1.35 — дерево (Ambidexterity и Ballistics на двуручной булаве дают 0 по ablation; у корпуса Titanic Impacts, Counterweight, Disemboweling).
- Предметы и supports генератора разрыв не объясняют (замены выше).
- Essence Drain / Occultist: мерило слабое — 1 свой билд Occultist (1.47M / 133k) и 1 Wickedness; медиана 5.9M берётся из похожих по тегам. Против своего Occultist отношение √(DPS·EHP) ≈ 0.61, а не 0.24. Тот же оборонительный перекос utility (Tempest Shield, Clarity, Immortal Call; без Malevolence/Zealotry).
- Предложение: (1) пробовать transfigured-варианты названного камня как кандидатов основного навыка (запись в `assumptions`); (2) добавить в пул utility warcry/exert и баффы с длительностью с подтверждением PoB; (3) не считать мерило по похожим тегам сопоставимым при `own` < 3 в К3 без пометки. Код не менялся.

## 16.12.2026 — самоцветы дерева в `readBuild`

- Подозрение 16.12 подтвердилось: `readBuild` (`analysis-candidates.mjs`) читал `Spec > Socket`, а PoB хранит `Spec > Sockets > Socket`; самоцветы дерева не видели легальность (`build-feasibility`), identity выдачи, `trimTreeLeaves` (могли срезаться гнёзда), architecture repair и point transfers. Теперь читается `Sockets.Socket`, пустые гнёзда (`itemId 0`) пропускаются. На билде корпуса с 10 самоцветами: 0 → 10.
- Тест `read-build-jewels.test.mjs`; целевые тесты потребителей 20/20, полный набор не запускался.
- Перемер (600 расчётов, только генерация, private `gen-20261216/`; прогноз ±5% записан до запуска — подтверждён): Essence Drain 783k / 93.4k без изменений (0.237 мерила), Cyclone 1.01M → 1.00M / 41.7k → 42.6k (0.253), оба passed, новых отказов по легальности нет. Исправление не влияет на силу: генератор ставит самоцветы через `changes.jewels`, а не через `readBuild`; разрыв с мерилом (медианы 5.9M и 8.8M DPS) — в другом слое.

## 16.12.2026 — этап 5, часть 1: доводка дерева и связки, быстрые цены крафта

- `design-polish.mjs`, шаг бюджета `polish` (мин. 30, доля .18) — после keystones, до ремонтов. Дерево: PoB Node Power (радиус 6) оценивает notables и каждую занятую ветвь за один запрос, слабые ветви меняются на сильные notables, masteries и гнёзда с самоцветами при том же числе очков; обмен подтверждает полный расчёт. Связка: самые слабые supports заменяются замером на целой связке (при выборе и ещё раз на готовом билде).
- Обмен, сбивающий ману, разрешён со штрафом 10 пунктов: ману чинит последний шаг. Неоплачиваемый навык запрещён.
- `node_power` с радиусом ≤ 6 имеет цену 15 расчётов в ограниченной задаче; шире — по-прежнему отказ.
- Общие дефекты: rare и unique были с Quality 0 (теперь 20 на оружии и броне); totem/trap/mine supports брались без спроса; cluster «while holding a Shield» доставался двуручным и лукам.
- Цены крафта: `craft-lab/v2/draw.mjs` кэширует неизменную часть пула. Комплект из 8 rare: ~590 с → ~22 с, результат совпал по хэшу на всех 8 предметах. Полное табло до этого остановлено вручную: расчёт цен первой задачи шёл дольше 10 минут.
- Замер (600 расчётов, без workflow; отношение balanced к мерилу корпуса, private `gen-20261215/`):
  | Задача | Boss DPS до → после | EHP до → после | Отношение |
  |---|---|---|---|
  | Ground Slam | 450k → 776k | 21k → 31k | 0.55 → 0.87 (похожие навыки) |
  | Fireball | 861k → 694k | 44k → 84k | 0.28 → 0.35 |
  | SRS | 54k → 89k за миньона | 31k → 61k | 0.27 → 0.49 |
  | Barrage | 90k → 301k | 20k → 23k | 0.45 → 0.88 (похожие навыки) |
  | Cyclone | 569k → 1.01M | 27k → 42k | 0.15 → 0.25 |
  | Skeletons | 138k → 107k за миньона | 226k → 559k | 0.93 → 1.29 |
  | Essence Drain | 584k → 783k | 65k → 93k | 0.17 → 0.24 (похожие навыки) |
  | Holy Flame Totem | 241k → 214k | 41k → 97k | 0.30 → 0.43 |
  | Explosive Trap (300c) | 112k → 213k | 34k → 35k | 0.32 → 0.45; отказ: цены не подтверждены |
  | Champion, навык на выбор | не домерен | | 0.45 → ? |
- Прогноз: Cyclone 1.2–2.0M — не подтверждён (1.01M); Fireball +30–60% DPS — не подтверждён (сила ушла в EHP, balanced +25%); Barrage ≥ +30% — подтверждён; медиана 0.40–0.50 — подтверждена (0.45 по девяти задачам).
- Не сделано: полное табло на новом коде; `design optimize` в конце workflow (5.1); боевые условия (5.2). Слабее всего Essence Drain и Cyclone. Подозрение: `readBuild` (`analysis-candidates.mjs`) читает `spec.Socket`, а не `Sockets.Socket`, и не видит самоцветов дерева — проверить. Баланс «% DPS + % EHP» тянет Skeletons в избыточный EHP.

## 16.12.2026 — этап 4: мана и атрибуты последними

- `design-mana.mjs` заменил три прежних ремонта (`mana_kit`, `mana_corpus`, `mana_aura`): работает один раз, на готовом билде. Классы по порядку пользователя (изменён 15.12.2026): leech → cost → regeneration → Eldritch Battery. Меры складываются, каждая подтверждается PoB поверх предыдущих. Первый проход берёт только дешёвые (потеря DPS+EHP ≤ 25% × доля закрытого дефицита), второй — любые при DPS ≥ 60% исходного. Support для стоимости только заменяет другой, 6L сохраняется.
- Новые средства: bench crafts на кольца и amulet (flat cost, cost efficiency), Exarch implicit Mana Cost Efficiency на шлем, Inspiration вместо другого support, masteries и anoint по тексту, Clarity в свободный сокет или вместо ауры.
- Totems: PoB списывал непрерывную установку (5.1/с у Holy Flame Totem), поэтому «не сходились» и все билды корпуса с этим навыком. Теперь 2 установки/с, см. `docs/BUILDING.md`.
- `repairAttributes`: требования, оставленные поздними слоями (Lightning Coil), закрываются аффиксами rare.
- Бюджет: шаг `repairs` только для атрибутов, новый шаг `mana` (мин. 24).
- Замер (600 расчётов, без доводки; private `gen-20261215/s4*.jsonl`): **9 из 10 приняты**, у всех основных прототипов сходятся мана, стоимость Life и требования.
  | Задача | Boss DPS | EHP | Мана до → после | DPS после ремонта |
  |---|---|---|---|---|
  | Essence Drain | 584k | 65k | −189 → +2 | 0.82 |
  | Holy Flame Totem | 241k | 41k | −39 → +8 | 0.94 |
  | Fireball | 861k | 44k | −37 → +5 | 0.90 |
  | SRS | 54k за миньона | 31k | −57 → +6 | 1.00 |
  | Skeletons | 138k за миньона | 226k | −57 → +20 | 0.76 |
  | Barrage (до bench на 2 вещи) | 90k | 20k | −19 → +12 | 0.80 |
  | Boneshatter | 1.18M | 29k | −68 → +119 | 0.96 |
  | Cyclone, Ground Slam | 569k, 450k | 27k, 21k | ремонт не нужен | — |
  | Explosive Trap (300c) | 112k | 34k | −103 → +16 | 0.92; отказ: цены не подтверждены |
- Прогноз: totem без ремонта — не подтверждён (понадобился небольшой); Essence Drain −5…−25% DPS — подтверждён (−18%); Fireball без потери > 15% — подтверждён.
- Не сделано: миньоны платят как за непрерывный призыв (Skeletons теряет 24% DPS на Inspiration, возможно зря) — нужна обоснованная частота, как у totems; требования камней до выбора supports (п. 3 этапа) закрываются ремонтом, а не выбором; полное табло с доводкой и К3 на новом коде не запускалось.

## 15.12.2026 — этап 3, часть 2: вспомогательные камни, уровни комплекта, табло

- `design-utility.mjs`: корпус — медиана 4 резервирующих навыка, движение 98%, curse/mark ≥ 60%, guard 45%; у прототипа было 1–2 ауры. После ремонта маны свободные сокеты заполняются группами по одной, каждая подтверждается PoB поверх предыдущих; запрещено ломать ману, Life, резерв, атрибуты, лимит кнопок. Если лучшему камню не хватает одного атрибута, он ставится на минимум вещей, когда весь набор выигрывает. Движение — по частоте корпуса. Камни со скрытой ценой (Petrified Blood, Arcane Cloak, Blood and Sand) — только при доле ≥ 25% в похожих билдах.
- Уровни комплекта: `strong` (тир 3, до 5 аффиксов) и `affordable` (тир 5, до 4, без уровня камней) — по умолчанию при указанном бюджете; явно — `constraints.kit`. Это не цена.
- Табло 10 задач (private `gen-20261215/board-s3`, 600+24+30, только с нуля, 55 мин): valid 5/10 (прогноз 5–6), медиана К3 0.36 по 5 принятым:
  | Задача | Boss DPS | EHP | К3 | Итог |
  |---|---|---|---|---|
  | Ground Slam | 472k | 21k | 0.57 (слабое) | принят |
  | Fireball | 871k | 43k | 0.28 | принят |
  | SRS | 47k за миньона | 62k | 0.36 | принят |
  | Cyclone | 592k | 29k | 0.16 | принят |
  | Champion без навыка: Boneshatter | 858k | 26k | 0.46 (слабое) | принят |
  | Essence Drain, Holy Flame Totem | 834k, 189k | 32k, 48k | — | мана −97, −98/с |
  | Barrage, Skeletons | 119k, 138k | 20k, 237k | — | стоимость Life |
  | Explosive Trap (300c) | 85k | 41k | — | стоимость Life, бюджет не подтверждён |
- После табло исправлено: слои проверяли только ману (теперь и стоимость Life, и резерв); остаток стоимости Life закрывается Life Regeneration на rare; keystone сверяется с текущим билдом, а не только с перестроенным деревом; поздние ремонты видят броню без eldritch и амулет с anoint; после `mana_kit` запоминается новый комплект.
- Повтор затронутых задач (только генерация): Barrage 109k / 22k и Skeletons 75k / 585k — приняты; Boneshatter 1.18M / 29k — принят; у Explosive Trap остался только бюджет. Полное табло на исправленном коде не повторялось.
- Оговорки: guard, curse, golem считаются активными всегда; у Skeletons набор перекошен в EHP (оценка слоя — сумма процентов DPS и EHP); refinement 24 расчёта в Ground Slam ничего не добавил.
- Не сделано из этапа 3: unique до заполнения rare; уровни по фактическим ценам (перенести в этап 6).

## 15.12.2026 — этап 3, часть 1: аффиксы по измеренной пользе

- `design-gear.mjs`: на rare-комплекте было занято 3–4 аффикса из 6, без урона на броне и украшениях. Теперь открытые места (до 5 аффиксов на вещь, тир 3, средние значения) заполняются типами, упорядоченными по приросту на вещь в PoB; заполненный комплект берётся, только если он лучше пустого. Ремонты сохраняют тот же порядок (`row.kit_fill`).
- После unique и keystones сопротивления восстанавливаются на оставшихся rare.
- Замер, 600 расчётов, против этапа 2: Ground Slam 206k → 249k boss DPS (+21%), EHP 17.2k → 19.4k (+13%), Lightning 63% → 75%; Essence Drain 447k → 576k (+29%), EHP 27.2k → 31.7k (+16%), мана −89 → −97/с (остаётся отклонён, этап 4). Прогноз: DPS +25…40% / +15…30% — у Ground Slam ниже прогноза, у Essence Drain в пределах.
- К3 (без refinement): Ground Slam 0.39, Essence Drain 0.12 — оба мерила слабые (< 3 своих билдов).
- Ограничение: цена таких вещей не проверена, `GlobalSkillGemLevel` на амулете дорог; два уровня комплекта и бюджет — в остатке этапа.
- Остаток этапа 3: уровни комплекта по цене, unique до финального заполнения, ауры под свободный резерв, curse/mark, guard, movement, golem.

## 15.12.2026 — этап 2: бюджет расчётов

- `design-budget.mjs`: у каждого шага прототипа гарантированный минимум и доля остатка, сумма равна доле прототипа (было 113%); неиспользованное переходит дальше. Несколько архитектур — дешёвый отсев (90 расчётов каждой при бюджете 600), остаток — лучшей (`<id>--full`); при малом бюджете считается одна, остальные явно `not_evaluated`.
- Замер (private `research/lab/gen-20261215/`, прогноз записан до запуска; только генерация, без refinement), √(boss DPS·EHP):
  | Бюджет | Ground Slam / Juggernaut | Essence Drain / Occultist | мана ED |
  |---|---|---|---|
  | 160 | 54k (175k DPS) | 98k (351k) | −205/с |
  | 400 | 60k (206k) | 111k (461k) | −129/с |
  | 600 | 60k (206k) | 110k (447k) | −89/с |
  | 1000 | как 600 | как 600 | −89/с |
- Слоёв, не решённых из-за бюджета, нет ни в одном прогоне (прогноз «на 160 будут» не подтвердился). Одна архитектура расходует 270–370 расчётов, дальше пробовать нечего: сила упирается в варианты (этап 3), не в бюджет. По умолчанию 600 + 24 (отсев + полный расчёт лучшей); табло с прежней политикой 160 несопоставимы.
- Открытый запрос (Champion, 600): Boneshatter passed, 578k boss DPS, 421 расчёт, 4.3 мин.
- Исправлено: непонятая PoB строка взятого уникального предмета (Ryslatha's Coil) давала `unparsed_item_mods` и отказ; теперь это «не рассчитано», как у вещей автора; строки собственного комплекта по-прежнему отказ. Приоритет `balanced`, заданный явно, в отсеве давал всем одинаковую оценку.

## 15.12.2026 — этап 1: честное мерило и подсказки по своему навыку

- `corpus yardstick` (`corpus-yardstick.mjs`): 831 билд корпуса пересчитан на конфигурации генератора (боевые условия автора сброшены, bandit/Pantheon оставлены): T16 map boss DPS основного скилла + sustained EHP. Медиана — 0.34 авторского DPS. Авторские числа в карточках не тронуты; результат — private `research/lab/corpus/yardstick.json`, привязан к версии адаптера (после её смены пересчитать). 0 DPS (Discharge без зарядов) и бесконечный EHP — unknown, в медиану не входят; одинаковые варианты билда считаются один раз.
- `design hints`: `own` (билды самого навыка) отдельно от `share`; восхождение сужает выборку только при ≥ 3 своих билдах; notables восхождения — только из билдов этого восхождения. Мерило: свои билды от 3, иначе ближайшие по тегам с `weak_reference`.
- Табло: `yardstick.ratio` = √(DPS·EHP) выданного прототипа к медиане (К3), информационно. Мерило есть у всех 9 задач с навыком; у champion-open — по выбранному навыку. Слабое: Ground Slam, Barrage (0 своих), Essence Drain, Explosive Trap (1).
- Ограничение: условия с настоящим источником не засчитаны ни одной стороне (этап 5); DPS миньонов — за одного миньона с обеих сторон.
- Память: 6 параллельных расчётов по ~1.5 ГБ на хост исчерпали ОЗУ. Пул запускает хост сверх первого, только если после него свободно ≥ `POB_MEMORY_RESERVE_MB` (4096); хосты моложе 2 минут учитываются как ещё не выросшие. `corpus yardstick` по умолчанию — один процесс (633 билда за 14 мин). Полный набор тестов: 691/691.

## 15.12.2026 — аудит состояния и редакция 6 плана

- Smoke 2 от 12.12 оборван на первой задаче. Повтор трёх задач (necro, occultist, saboteur) на коде 12.12: 0 из 3, метрики как в smoke 1; `manaKitRepair` ничего не принял.
- Essence Drain с 640 расчётами: 459k boss DPS, мана −163/с; refinement прерван лимитом времени аудита.
- Мерило корпуса завышено авторской конфигурацией (Essence Drain / Occultist 4.10M → 1.20M без пяти флагов).
- Найдены дефекты: семена включены по умолчанию в CLI `design workflow`; `design deliver --budget` без `--request` игнорируется. Код не менялся.
- План: [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md), критерии К1–К8. Целевые тесты 58/58; полный набор не запускался.

## 12.12.2026 — редакция 5: билд с нуля по запросу

- Назначение уточнено пользователем: лаборатория собирает билд с нуля; основа запроса — камень урона; класс, keystone/notable, уникальные — по желанию; «лучший» — баланс урона и защиты; результат готов к игре; корпус — подсказки и мерило. Редакция 4 отменена, `design recommend` удалён ([план](SYSTEM-ROADMAP.md)).
- Диагноз табло 3b: все 7 принятых результатов — семена (чужой билд с заменённым скиллом); прототипы с нуля 11k–334k boss DPS, 8/10 отклонены.
- Код: `design-hints.mjs` (`design hints`), подсказки в генераторе (порядок проб поддержек без отсечения, +3·share к ценности notables, keystones с долей ≥ 25% в пробу PoB), выбор до 3 восхождений без класса, `required_nodes`, приоритет `balanced` (√(boss DPS·EHP)) по умолчанию, семена выключены по умолчанию, `design request --skill`, `design deliver --xml`.
- Smoke 1 (`research/lab/gen-20261212/smoke-hints1`, только с нуля): jugg 112k → 231k (passed), necro 11.7k → 43.9k, occultist 240k → 400k, saboteur 71k → 125k; 3 из 4 отклонены только по мане (дефицит 95–240/с, ремонт по нормам семейства не помогает).
- Затем: ремонт маны комплектом (regen/leech) и Lifetap (`manaKitRepair`), слой уникальных предметов из подсказок (`design-uniques.mjs`, цена — нижняя строка poe.ninja, при бюджете ≤ 50% бюджета).

## 12.12.2026 — редакция 4: подбор лучших билдов (одна сессия; отменено в тот же день, см. редакцию 5)

- План переписан ([SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md), редакция 3 — в архиве): продукт «запрос → лучшие билды» вместо дальнейших волн генератора. Причина: 730 реальных билдов корпуса, пересчитанных PoB для 3.30, не ранжировались под запрос; генератор давал 7/10 valid за 17 мин.
- `design recommend` (`design-recommend.mjs`): фильтры запроса (восхождение, навык, в т.ч. из свободного текста, темы, кнопки, минимумы, бюджет), оценка по перцентилям корпуса с приоритетом, один билд на навык + восхождение, `--verify K` на стандартных встречах T16, `alternatives` при < 3 совпадений. Индекс цен и легальности корпуса — `research/lab/corpus/price-index.json` (~1 мин сборка, < 1 с далее).
- Цена в подборе — нижняя граница: подтверждённые строки + `unique_variant_match` (вариант уникального по тексту предмета, напр. Mageblood «4 Flasks») / `unique_floor`. Найдено: строгий ledger оставлял Mageblood, Ashes of the Stars и др. без цены (`snapshot_variant_ambiguous`, `delivered_operations_not_in_snapshot`).
- `design deliver` (`design-deliver.mjs`): build.xml, код PoB (round trip), встречи, пробелы, ledger, легальность, `guide-RU.md`.
- Слой агента: `poe-build-design/SKILL.md`, `BUILDING.md`, `AGENTS.md`, bootstrap `next`, README. Тесты `design-recommend.test.mjs` (12).
- Цены poe.ninja обновлены; `corpus discover poebuilds` 3.30: 249 ссылок (126 новых) → `corpus add-list`.
- Сквозная проверка: [отчёт](progress/product-e2e-20261212.md) — 7/10 задач с билдом за секунды, сильнее генератора 3b на 5 из 6 сопоставимых.
- Черновик `craft-analytic.mjs` (волна 5, A) не подключён: перенесён в private `research/lab/wave5-20261209/A/draft/`.

## 09.12.2026 — волна 4: M, N, O

- M [отчёт](progress/prices-wave4-20261209.md), `6d41412`: ledger берёт рынок локальной базы при league/platform = null (причина 0 подтверждений на 3b); флаконы — `craft_upper_bound_confirmed` (база NPC, alteration, Bauble, bench enchant); Tattoo/Runegraft из exchange overview (53/31); граница выше цены Mirror — unknown с пометкой. Офлайн на 3b: unknown 201 → 89, market 95, craft 17.
- N [отчёт](progress/craft-coverage-wave4-20261209.md), `720acd9`: essence/fossil по целевым модам, eldritch implicit, перевод шкалы тиров. Волна 2: 10 → 15/88 (с эскалацией 23/88); волна 3: 7/57 без изменений. Остаток требует ≥ 1.7·10⁵ бросков — не лечится эпизодами (бэклог alt-regal-exalt).
- O [отчёт](progress/priceable-delivery-wave4-20261209.md), `8d5db5b`: legacy explicit → тир 3.30 не сильнее авторского (abyss jewel elem — pass без PoB), `fail` rare → ремонтируемые слоты, tie-break по классу цены, видимая цена замены. Замена unknown-предметов при текущих долях не получает расчётов.
- Проводка `8298e6a`: полный ledger с крафтом только у выданного прототипа (генератор — `craft:false`), tie-break в `prototypeHandoff`, поля `rare_replacement.unknown/unknown_calcs`. Тесты 676/676.
- Не взято в работу (бэклог): экспорт цели в шкале craft-lab и essence-only моды в `design-acquisition.mjs`, текст Item Rarity 3.30, эскалация эпизодов по умолчанию, uniques для abyss-слотов.

## 09.12.2026 — пакет L и пересмотр плана

[Отчёт L](progress/regressions-wave4-20261209.md), `9a7db15`: регрессии 3b вызваны резервом ремонта seeds, который урезал доли seed jobs (обрывался подбор supports). Резерв теперь оплачивают scratch jobs (`reserveLedger`, тест). Частичное табло на elem, necro, occultist: 3/3 valid, fit pass (прогноз 2–3). Тесты 650/650. План переписан: [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md) — P0 smoke-табло перед commit, P1 дешёвые рычаги цены, P2 генератор выбирает оцениваемые предметы, P3 ограниченный охват крафта, P4 раздельные счётчики качества и бюджета, P5 приёмка 4b, P6 расширение набора задач, P7 обучение по критерию. Уборка: удалены промежуточные табло 25–30.11, бэкапы 26.11, устаревший архив данных 24b.

## 09.12.2026 — приёмка 3b

[Отчёт](progress/acceptance-wave3-20261209.md). Код `3ed0b09`, 17.4 мин. 7/10 valid, 6 fit, 0 certified, QA 7/7 pass. Сила: slayer 0.15M → 44.2M, jugg 0.81M → 4.74M, deadeye 31k → 1.88M. Регрессии: elem, necro, occultist — `no_prototype`; `market_snapshot_confirmed` = 0, потому что ledger не берёт рынок из локальной базы при league = null.

## 09.12.2026 — волна 3: цены, легальность, ремонт seeds

Решения 09.12: подтверждённая цена — датированные строки poe.ninja (`market_snapshot_confirmed`); rare и крафтовые флаконы — верхняя граница полной оценки крафта (`craft_upper_bound_confirmed`, `k` assumed, видимая пометка); пользователь разрешил сеть и передал решения координатору.
- H [отчёт](progress/legality-wave3-20261209.md), `9dcd163`: enchant-источники 3.30 по patch notes и PoE Wiki (Heist на Body Armour/оружии, Harvest alt quality, Talisman на своей базе — available; Scourge, Crucible, удалённые socket-enchant — unavailable); заголовок аффиксов PoB, вывод catalyst, legacy-диапазоны, заменённый base implicit. Активные rare волны 2: 74/14/0/0 → 79/7/2/0; задачи items pass 6 / unknown 2 / fail 2. Ложных pass нет.
- I [отчёт](progress/seed-repair-wave3-20261209.md), `60e0fe7`: ограниченный ремонт отклонённого сильного seed до fallback (резерв min(16, 10%) расчётов, те же gates). Jugg 0.81M → 4.74M (контрольный generate, все gates), deadeye 31k → 8.1M / 1.88M офлайн; necro (ES cost) и saboteur (life cost при зарезервированной мане) не чинятся — нет составных ходов.
- G `3ed0b09`: `market_snapshot_confirmed` в ledger; исправлены ложный `inconsistent_currency_conversion` (сравнение с Currency-снимком расчётов) и сопоставление gem quality 0, links < 5, `Variant: Current`; 43 позиции «нет в feed» — крафтовые флаконы; `price refresh` с новыми категориями Essence 78 / Fossil 25 / Omen 12 / Resonator 4. Офлайн на волне 2: poe.ninja подтверждает 29 из 206 позиций; оценка крафта — 0/88 rare и 0/43 флаконов (`no_success_in_episodes`, `implicit_outside_route`, `structure_unknown`; флаконы — нет цены базы, только нижняя граница). Итоговый замер после refresh идёт.
- Проводка координатора: `reference-store.mjs` (курс Divine как в расчётах, тест в `enrichment.test.mjs`), `design-workflow.mjs` (request в `marketReferences`, разбивка подтверждённой суммы в гайде). Полный `node --test` 648/648.

## 09.12.2026 — волна 2b: регрессия slayer, fail-rare, предупреждения силы

D+F [отчёт](archive/progress-20261209/slayer-fix-wave2b-20261209.md), `e75e062`: `pob-worker.lua` после `replace_items` возвращает группу, выданную предметом, на её место и держит `mainSocketGroup` на той же группе; `ADAPTER_CONTRACT` v2 (кэш пересчитается). Slayer repro: 0 → 61.5M CombinedDPS, 5 supports. Rare с `fail` удаляются из неактивных наборов и сирот. E [отчёт](archive/progress-20261209/strength-warning-wave2b-20261209.md), `1aef778`: информационное `strength_warnings` (выданное против лучшего seed и прошлого табло, порог 0.25, `--seed-scope fallback|all`); на волне 2 — ровно deadeye и slayer; gates не меняются. Тесты 631/631.

## 09.12.2026 — волна 2: приёмка на замороженном коде

[Отчёт](archive/progress-20261209/acceptance-wave2-20261209.md). Код `9ea902d`, fingerprint 02617a52, `task_set_sha256` 3f26f8b5. 10/10 replay-valid, 9 request-fit, 0 certified, QA 10/10 conditional, 10.9 мин, 2089 расчётов. items pass 4/10 (было 2), sockets unknown 0/10 (было 2), unavailable в активных наборах 0. Найдена регрессия волны 1 у slayer-cyclone (seeds теряют supports главного линка после легализации кольца с item-granted skill, выдан fallback 0.15M вместо 44M); deadeye честно отклонил seed с Ornate Quiver (fallback 31k вместо 2.2M). Главный блокер certification — budget 10/10 (206 `variant_quote_missing`).

## 09.12.2026 — волна 1: легальность, цена крафта, движок

Отчёты: [legality](archive/progress-20261209/legality-wave1-20261209.md), [price](archive/progress-20261209/price-wave1-20261209.md), [engine](archive/progress-20261209/engine-wave1-20261209.md). Коммиты af6f792, f0566f9, 4c68de2; tests 617/617. Все item sets в отчёте легальности, решатель гибридных merged lines, масштаб магнитуды, привязка enchant (85 rare: 57/21/7/0). Sockets/links/colours/quality в craft estimate, база по ilvl, kit-проверка бюджетных замен, легализация неактивных наборов; у Saboteur `craft_pricing: {routes: basic}`. Ключ кэша PoB по `ADAPTER_CONTRACT.version` (кэш не сброшен), encounter в процессе (3–5×), детерминированные `engine_warnings`, протокол 7a `learning effect`.

## 09.12.2026 — волна 0: пакеты параллельных сессий

[Итог](archive/progress-20261209/baseline-20261209.md). Коммиты 8b9fd06…fd25dfb; tests 588/588. Легальность шаг 2 ([отчёт](archive/progress-20261209/item-legality-20261209.md)), sockets и обязательные сценарии ([отчёт](archive/progress-20261209/sockets-scenarios-20261209.md)), полезность Supports ([отчёт](archive/progress-20261209/support-utility-20261209.md)), обучение 7b/7e ([отчёт](archive/progress-20261209/learning-speed-20261209.md)), цена rare через крафт ([отчёт](archive/progress-20261209/craft-pricing-20261209.md)), замена rare ([отчёт](archive/progress-20261209/rare-replacement-20261209.md)), `scoreboard qa` ([отчёт](archive/progress-20261209/scoreboard-qa-20261209.md)). С этого дня главная сессия — координатор, исполнители — отдельные сессии (до 3).

## 09.12.2026 — курс Currency: биржа poe.ninja вместо stash currency/overview

Цены обновлены по просьбе пользователя. Устаревший эндпоинт `stash/current/currency/overview` дал Divine `chaosEquivalent` 130.8: это среднее из редких выборок pay/receive (14–20 объявлений). poe.ninja показывает 251 (скриншот пользователя), а `divineValue` предметных фидов даёт 250.8. Currency теперь берётся из `exchange/current/overview` (`normalizeExchange` в `fetch-economy.mjs`, `overviewUrl` в `price-refresh.mjs`): цена = `primaryValue` при `core.primary = chaos`, имена — из `items`. Divine 250.8, в категории 108 позиций вместо 38. Добавлен тест в `enrichment.test.mjs`. Снимок Currency 13:20 со значением 130.8 сохранён в истории как ошибочный источник.

## 09.12.2026 — план: цена rare через стоимость крафта

Код не менялся. В SYSTEM-ROADMAP добавлен п. 2: craft-backed estimate для rare (база + p90 расхода маршрута + bench, режимы craft/buy с коэффициентом `k`, калибровка `k` по quotes, отдельный вердикт `estimated_within_budget`, confirmed/certified не затрагиваются). Прежние п. 2–5 сдвинуты на 3–6. Добавлен п. 7 «Обучение»: аудит кода показал, что модель почти не влияет на генератор (только `orderByModel`, 0 из 11 кандидатов принято, цель — потеря при удалении, а не прирост при добавлении); план 7a–7f: замер против «без модели», честная приёмка, цель из траекторий поиска, доведение до решений, скорость, данные.

## 30.11.2026 — легальность предметов, шаг 1

da980b5, tests 527/527. PoB-роллы `{range:r}(a-b)` разрешаются по pinned applyRange; неизвестный ilvl не блокирует при модах ≤ ilvl 86. Rare в выдаче табло: structural pass 36 → 45, unknown 49 → 40, fail 0. Frozen acceptance из корня (fingerprint 58c4f21b): 10/10 valid, 9 fit, 0 certified — как в прогнозе; `items` unknown остаётся на всех задачах.

## 30.11.2026 — self-degen, metered budgets, пути refinement, market references

[Отчёт](archive/progress-20261130/metered-budget-acceptance.md). Коммиты fc8e878, a8b78e3, 2d1109d, 29a7753; tests 525/525. Frozen acceptance из корня проекта: 10/10 replay-valid, 9 request-fit, 0 certified; artifact QA 10/10. Промежуточные прогоны c363a60 (Skeletons no_prototype из-за недосчёта бюджета) и a8b78e3 (запуск из poe-db, refinement ENOENT — несопоставим) сохранены как негативные. Saboteur budget unknown — нехватка quotes на 10 author rares, не дефект. Блокер certification на всех задачах — `items` unknown и неподтверждённый бюджет; новый план — [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md).

## 27.11.2026 — сохранение архитектуры и paid-event boundaries

[Отчёт](archive/progress-20261130/architecture-boundary-retention.md). Код4f5f10d, tests516/516. 7/10 replay-valid, 5 request-fit, 0 certified, 1890logical evaluations +42artifact checks, те же160+24+30. Сохранены прежние пять fits; цель+2fit не достигнута. Native Champion даёт conditional Bladefall; ED/HFT upkeep и Saboteur300Chaos не доказаны. Inactive variant diagnostics исправлены через PoB; active unparsed не скрыты. Model/main frozen, UIautomationfalse.



## 21.12.2026 — B3 screening/resource repair

Production-код получил fail-closed screening для structural/payment warnings, per-skill utility payment diagnostics и запрет socket-destroying unique items. Targeted tests 38/38. Full suite 769/770: единственный fail — private wave5 draft test с отсутствующим импортом, существующий вне production path. Held-out после фикса ещё не перезапущен, прогноз записан в NEXT-SESSION.
