# Точка входа для следующей сессии — 25.11.2026 (после пакета 12b)

Разработка продолжается по поручению пользователя. Пакеты 1–11 — локальный коммит 6aeef79 на ветке wp2-wp9-corpus-generator (без push); пакеты 12, 12b и правки навыков — в рабочей копии. Незакоммиченные изменения не сбрасывать и не считать мусором. Commit/push — только с разрешения пользователя.

## С чего начать

1. Прочитать корневой AGENTS.md, выполнить bootstrap по его инструкции.
2. Прочитать этот файл, HANDOFF.local.md (если есть), таблицу этапов и последние пакеты SYSTEM-PROGRESS.md. Историю чата/JSONL не читать.
3. SYSTEM-ROADMAP.md — целевой план S0–S8; SYSTEM-PROGRESS.md — фактическая реализация (последний пакет 12b), подробные отчёты параллельных сессий — docs/dev/progress/. LOCAL-PRICES.md — формат локальных цен; дополнения в конце заменяют ранние ограничения.
4. Перед правками проверить активные задания, обучение и очередь UI 4317. Не менять fingerprint во время evaluation: на безопасной границе выключить automation штатным API, сохранить снимок research/lab/ui/checks/<пакет>-before.json, после работы вернуть прежний режим.
5. Параллельные сессии — в той же папке (worktree не содержит данных, PoB и незакоммиченного кода), с непересекающимися файлами, без commit и UI; отчёт каждая пишет в docs/dev/progress/<имя>.md, основная сессия проверяет тесты и сводит итог в SYSTEM-PROGRESS.

## Что реально работает

- Durable design jobs: ID, этапы, лимиты, checkpoint, лучший проверенный результат, общая блокировка CLI/UI, stop/deadline на границах вызовов PoB, no-progress. Мгновенная остановка активного PoB не гарантируется.
- Общее XML/scenario/version state и replay экспорта для search, optimize, generate, денежного финала и replayOptimization.
- Request filters: Skill, Ascendancy/level, числовые минимумы, mana/resists, buttons; неподдержанное отклоняется, неизвестное не проходит.
- Локальная полная ведомость комплекта (exact/estimated/unknown, точные варианты, дата, рынок, включённые операции, согласованный курс). Rare-компоненты несут записи операций получения; finalize пишет quote-requests.json.
- Локальный generate/job по одному base XML: plans или ограниченный beam с распределением квоты по категориям с учётом цены, соседи rare (снять аффикс, тир вниз/вверх), упрощения; Pareto и priority; partial и лучший проверенный XML при лимите.
- `item acquire`: операции rare и craftsim-сценарий без вероятностей и цены.
- `design robustness` и этап `request.robustness` в локальном generate/job: обязательные сценарии (map boss и rare тира запроса) решают итог, остальные — stress; unknown не pass.
- S7: контракт равного бюджета (`compare verify|summary`), история активаций модели и `learning rollback --to`.
- Навыки ассистентов описывают эти команды.

Последние демонстрации (СИНТЕТИЧЕСКИЕ цены, не рынок): s11-rare/priced — Ring 1 без Intelligence 29 Chaos при том же boss DPS 541724 (max hit 5701 против 5710); s6-robustness-s11-priced — map boss и rare проходят, pinnacle/uber — stress fail, profane — avoid. Читать выборочные поля report, не каталоги целиком.

## Чего пока нет

S0–S5 частичные, S6–S8 первые срезы. Субъективные проценты из чата не являются метрикой готовности.

- Вероятностей и стоимости маршрутов крафта; bench-добавлений в открытые аффиксы; независимого подтверждения цен и availability.
- Replay вложенных Clusters (items остаётся unknown); согласованности aura metadata; игровой проверки (certified — только по расчёту и локальным ценам).
- Нескольких main-skill архитектур в локальном поиске; отчёта о цене компромиссов.
- Этапа robustness в обычном (не локальном) generate; восстановления в вердикте модов карт; mana в stress-сценариях.
- Реального сравнения равного бюджета и доказательства улучшения обученной модели; resume внутри поискового шага.

## Следующий крупный пакет

Порядок по зависимости и риску. Каждый пункт доводить до рабочего XML/отчёта и целевого теста, не только до обвязки.

0. Сохранность: пакеты до 12b — коммиты 6aeef79, 02172ed; пакет 13 — в рабочей копии до разрешения на коммит.
1. S6 — сделано (пакеты 13, 15): восстановление, mana по сценарию, этап в обычном generate, burst и бой без фласок. Осталось: частичный uptime фласок (не моделируется).
2. S3 — сделано (пакеты 13–14): craftEstimate (estimated/unknown), bench-соседи и пакеты двух rare (включены в локальный поиск), request.craft_estimates. Пакет 17: сравнение chaos spam, essence и fossil маршрутов (--policy auto). Осталось: harvest и пары fossil, multimod, цены эссенций в локальном снимке для выбора лучшего.
3. S4 — пакеты 14–15: несколько base XML с равной долей и общим Pareto; смена main skill внутри базы (opt-in, локальный поиск). Осталось: адаптивное распределение расчётов между архитектурами — только после реального сравнения S7.
4. S5 — отчёт tradeoffs сделан (пакет 14). Осталось: удаление зависимых групп целиком (поддержки + аура + источник маны как одна операция).
5. S7: первое реальное сравнение равного бюджета (allocateMoves против прежнего порядка ходов) — только с согласия пользователя, в новых каталогах; затем траектории и обучение порядка ходов.
6. S8: навыки обновлены (пакеты 12b, 15). Осталось: один реальный сквозной прогон ассистента от запроса пользователя до гайда по навыкам, без подсказок разработчика.
7. S2 checks по фактам сделаны (пакет 16). Отложено: остаток S0 (большой benchmark не повторять автоматически), NestedClusters replay (сейчас items unknown), aura metadata consistency.

Параллельно без конфликтов: п. 1 (analysis-encounter, design-robustness) и п. 2 (design-acquisition, craftsim, price-ledger), если этап в обычном generate из п. 1 делать после п. 2. Пункты 3 и 4 трогают design-local-search/design-generate и идут последовательно. П. 6 — в конце, только навыки и документы.

## Как тестировать

Тестовые команды ниже выполнять из `poe-db`. Нужны подготовленные локальные базы, закреплённый PoB и Node 24+; точные версии — bootstrap. Полный `node --test` и длительный benchmark не являются повседневной проверкой. Пользователь предпочитает меньше прогонов: синтаксис изменённых файлов, 1–2 содержательных целевых теста и один короткий smoke по необходимости.

Синтаксис: `node --check scripts/<changed-file>.mjs`.

Выбирать тест по изменённому поведению:

| Область | Команда |
|---|---|
| Автопакеты, request и реальный apply/replay | `node --test test/local-packages.test.mjs` |
| Цены полного комплекта и курс | `node --test test/price-ledger.test.mjs` |
| Конечный XML, drift, provenance | `node --test test/design-state-export.test.mjs` |
| Лимиты, stop/deadline, no-progress | `node --test test/calculation-control.test.mjs` |
| Jobs/resume и lease | `node --test test/design-jobs.test.mjs` |
| Операции получения rare, allocation | `node --test test/design-acquisition.test.mjs` |
| Robustness (S6) | `node --test test/design-robustness.test.mjs` |
| Равный бюджет, откат (S7) | `node --test test/search-compare.test.mjs test/bench-design-search.test.mjs test/learning.test.mjs` |
| Очередь, восстановление и UI | `node --test test/training-recovery.test.mjs test/training-ui.test.mjs` |

Короткая контрольная группа: `node --test test/calculation-control.test.mjs test/design-state-export.test.mjs test/price-ledger.test.mjs test/local-packages.test.mjs test/design-jobs.test.mjs test/design-robustness.test.mjs test/design-acquisition.test.mjs`.

Последний прогон (пакет 12, с design-robustness и design-acquisition): **16/16 pass**, около 20 секунд. Ранее при передаче после пакета 10: 10/10.

Recovery/UI: **16/16 pass** (повторено в пакете 11b), протокол `research/lab/ui/checks/final-handoff-ui-tests-20261125.txt`. Синтаксис design-generate, design-search, price-finalize, price-ledger, design-jobs проверен успешно. Всего 26 тестов в двух группах, ошибок нет; новый полный генерационный smoke при передаче не запускался.

Smoke без полного scratch поиска: из корня проекта запускать существующий CLI с локальным request (проверить пути и SYNTHETIC маркировку): `node poe-db/scripts/agent.mjs design generate --request research/lab/designs/s10-auto/short-request.json --budget-calcs 12 --out research/lab/designs/handoff-smoke-NEW`. Использовать новый выходной каталог; не перезаписывать сохранённые доказательства. Команды/опции перед использованием сверять с CLI help, а не расширять каталог команд в документах.

Проверить: status done либо честный partial/reason; engine_used в лимите; selected XML существует; export replay pass/differences пуст; обязательные требования и полный бюджет выполнены; unknown сохраняет certified:false; SYNTHETIC цены не названы рынком. Для неизвестной цены не ожидать within_budget. При остановке проверить наличие partial отчёта и предыдущего verified результата. При изменении мутаций добавить отрицательный случай (например, дешёвый вариант ниже минимального DPS), а не только счастливый путь.

Реальные engine warnings, unparsed modifiers, applied supports и условия сценария читать до интерпретации чисел. PoB — условный расчёт, не игровой тест. Не ослаблять обязательные модельные гейты ради скорости.

## Ограничения пользователя

Без API моделей/ключей и новых внешних интеграций, серверов REST/MCP. Локальные CLI/файлы/PoB, ручной импорт цен. Существующий внутренний HTTP учебного UI не удалять молча. UI только для владельца и управления обучением; запросы билдов через ChatGPT/Claude Desktop с доступом к локальным инструментам. Не строить форму заказа билдов. Не менять личные билды или глобальные настройки; commit/push только с разрешения. В tracked файлах без личных данных и абсолютных путей.

Прогресс после каждого крупного пакета писать в SYSTEM-PROGRESS.md: что реально работает, проверки и доказательства, ограничения и следующий конкретный шаг. Обновлять верхнюю таблицу; сохранять старые результаты как историю, не выдавать их за актуальные.
