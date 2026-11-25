# Точка входа для следующей сессии — 25.11.2026 (после пакета 18)

Разработка продолжается по поручению пользователя. Пакеты 1–18 закоммичены локально на ветке wp2-wp9-corpus-generator (последний 3055e75, без push). Незакоммиченные изменения не сбрасывать и не считать мусором. Commit/push — только с разрешения пользователя.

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

Состояние после пакетов 11–18 (коммиты 6aeef79 … 3055e75): все пункты прошлого плана, не требующие решения пользователя, выполнены (подробно — SYSTEM-PROGRESS). Новый план по зависимости и пользе:

1. S7, нужно согласие пользователя (долгая нагрузка CPU): первое реальное сравнение при равном бюджете через compareDesignSearch — allocateMoves и новые ходы (rare, main-skill, групповые упрощения) против прежнего порядка на 8 нейтральных задачах; новые каталоги; классы improved/unchanged/regression/inconclusive по контракту. Без согласия — не запускать.
2. S4 после п. 1: адаптивное распределение расчётов между базами в generateLocalScopes (например, второй круг для лидирующих scope), принять только если сравнение равного бюджета покажет улучшение без регрессий.
3. S8: один реальный сквозной прогон ассистента по навыкам от запроса пользователя (design request → generate с robustness и craft_estimates → quote-requests → импорт цен пользователя → финал → RU-гайд), без подсказок разработчика; записать, где навык не повёл.
4. Скорость — пакеты 18–19: кэш пула unique и запросов цен; повторный пул ходов 28 с → 0.11 с. Осталось: первый вызов (разбор rare, загрузка каталога ~11 с) и общий профиль локального поиска.
5. S2/S3 по мере появления данных: replay вложенных кластеров на реальном билде (в корпусе таких нет); harvest-маршруты, пары fossil, multimod; цены эссенций и fossil в локальном снимке, чтобы best маршрута мог быть назван.
6. S6: частичный uptime фласок (сейчас только все активны / все выключены).
7. Выпуск (с согласия): один полный node --test, doctor --deep, новый PR из ветки wp2-wp9-corpus-generator в main, data release при изменении данных.

Обучение: отдельная сессия training-sources ищет источники билдов и ведёт цикл обучения; перед evaluation она просит заморозку кода. Пока идёт её evaluation, исходники не менять.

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
