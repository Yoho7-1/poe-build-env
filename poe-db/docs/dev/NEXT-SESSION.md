# Точка входа мастер-сессии — 25.11.2026 (после пакета 19)

Разработка продолжается по поручению пользователя. Работа закоммичена локально на ветке `wp2-wp9-corpus-generator` (без push; ветка опережает `main`). Незакоммиченные изменения других сессий не сбрасывать и не считать мусором.

## Промпт для новой мастер-сессии

> Ты мастер-сессия разработки системы в этой папке. Прочитай корневой AGENTS.md, выполни bootstrap, затем poe-db/docs/dev/NEXT-SESSION.md (этот файл) и HANDOFF.local.md рядом, если есть. Проверь `git status`, состояние сессий (раздел «Незавершённое») и UI обучения. Продолжай план из раздела «План» по порядку; пункты с пометкой «согласие» не запускай без явного ответа пользователя. Параллельные сессии запускай по правилам раздела «Параллельные сессии». Тратить меньше токенов: краткие выводы CLI, долгие прогоны в фоне, отчёты и JSONL целиком не читать. После каждого законченного пакета — краткая строка в SYSTEM-PROGRESS.md, коммит в текущую ветку, без push.

## Старт

1. Корневой AGENTS.md, `node poe-db/scripts/agent.mjs bootstrap`, этот файл, HANDOFF.local.md (если есть). Карта документов — [HANDOFF.md](HANDOFF.md).
2. `git status --short` и `git log --oneline -5`: чужие незакоммиченные файлы (см. «Незавершённое») не трогать.
3. Учебный UI: `GET http://127.0.0.1:4317/api/state` (automation, pending, активные runs). Перед правками кода на безопасной границе выключить automation штатным API (`POST /api/automation {"enabled":false}` с заголовками `x-lab-ui: 1`, `Origin: http://127.0.0.1:4317`, `Content-Type: application/json`), сохранить снимок `research/lab/ui/checks/<пакет>-before.json`, после работы вернуть прежний режим.
4. Команды и опции — только из CLI help (`agent.mjs help`, `<group> --help`); каталог команд в документах не дублировать.

## Состояние (кратко; подробно — SYSTEM-PROGRESS.md)

- S0–S5 частичные, S6 встроен в generate/job, S7 — контракт без реального прогона, S8 — навыки обновлены без проверенного сквозного прогона.
- Работает: durable jobs; replay и проверки состояния по фактам (certified строго); локальная ведомость цен и quote-requests; операции получения rare и оценки крафта (только estimated/unknown); локальный поиск по 1–4 base XML с равной долей, распределением по категориям с учётом цены, соседями rare, сменой main skill, упрощениями и отчётом tradeoffs; `design robustness` (обязательные и stress сценарии); `compare run|verify|summary`; история и откат модели.
- Демонстрации на SYNTHETIC ценах (не рынок): `research/lab/designs/s11-rare/priced` (выбор rare-варианта 29 Chaos при том же DPS), `s14-scopes/run3` (две архитектуры), `s15-robustness-flasks` (без фласок DPS ниже порога), `s16-certified` (certified true).

## Незавершённое на момент передачи

- **Сравнение S7 (согласие пользователя получено 25.11.2026, не запущено).** Команда: `node poe-db/scripts/agent.mjs compare run --out research/lab/benchmarks/s7-equal-budget-<дата> --budget 400` (из корня; около 25–40 минут, в фоне). Сравнивает стабильный генератор и joint search (rare-соседи и main-skill есть только в локальном пути и в это сравнение не входят). Перед запуском: общий operation lock свободен (иначе `conflict`), сессия обучения подтвердила заморозку `poe-db/scripts`, `poe-db/ui`, `poe-db/data/*.sqlite`, automation выключен. После: `compare summary <dir>`, итог в SYSTEM-PROGRESS; вердикт improved возможен только по independent-задачам без регрессий.
- **Сессия обучения «training-sources»** (отдельная сессия в этой папке): ищет допустимые источники ссылок pobb.in/pob.codes/pastebin, собирает билды, запускает цикл обучения. Владеет `poe-db/scripts/corpus-discover.mjs` и его тестом (эти изменения не закоммичены основной сессией). Отчёт — `poe-db/docs/dev/progress/training-sources.md`. Ей отправлен запрос на заморозку перед S7; ответа на момент передачи не было, operation lock был занят. Проверить её состояние и отчёт; закоммитить её файлы только после проверки тестов.
- Automation учебного UI — **выключен** основной сессией 25.11.2026 (снимок `research/lab/ui/checks/s13-before.json`; до этого был enabled, pending 0). Вернуть enabled после S7 и после завершения работы сессии обучения, если она сама его не вернула.

## План

1. **S7 (согласие получено):** выполнить сравнение из «Незавершённого» и записать вердикт.
2. **S4 после п. 1:** адаптивное распределение расчётов между базами в `generateLocalScopes` (например, второй круг для лидирующих scope); принять только если сравнение равного бюджета покажет улучшение без регрессий.
3. **S8:** один реальный сквозной прогон ассистента по навыкам: design request → generate с robustness и craft_estimates → quote-requests → импорт цен пользователя → финал → RU-гайд; записать, где навык не повёл.
4. **Скорость:** первый вызов построения пула ходов около 28 с (разбор rare и загрузка каталога около 11 с); общий профиль локального поиска на 40 расчётах.
5. **S2/S3 по мере данных:** replay вложенных кластеров на реальном билде (в корпусе нет примера); harvest-маршруты, пары fossil, multimod; цены эссенций и fossil в локальном снимке.
6. **S6:** частичный uptime фласок.
7. **Выпуск (согласие):** один полный `node --test`, `doctor --deep`, PR ветки в `main`, data release при изменении данных.
8. Отложено: остаток S0 (большой benchmark автоматически не повторять).

## Параллельные сессии

- Worktree не подходит: в нём нет незакоммиченного кода, `poe-db/data`, PoB и `research/`. Сессии работают в этой же папке с непересекающимися файлами, перечисленными в брифе.
- Сессиям запрещены commit/push/stash/reset, UI и automation, чужие файлы; отчёт каждая пишет в `poe-db/docs/dev/progress/<имя>.md`. Мастер проверяет их тесты, подключает CLI в `agent.mjs` (им владеет мастер) и сводит итог в SYSTEM-PROGRESS.
- Пока сессия правит модуль, его импорт может временно ломаться: smoke, зависящий от её файла, запускать после её завершения.
- Перед `learning evaluate` и `compare run` — заморозка кода и данных у всех сессий.

## Как тестировать

Из `poe-db`. Синтаксис: `node --check scripts/<файл>.mjs`. Выбирать тест по изменённому поведению:

| Область | Команда |
|---|---|
| Локальный generate, scopes, main-skill, plans | `node --test test/local-packages.test.mjs` |
| Rare acquisition, allocation, quote-requests | `node --test test/design-acquisition.test.mjs` |
| Оценки и маршруты крафта | `node --test test/craft-estimate.test.mjs` |
| Robustness | `node --test test/design-robustness.test.mjs` |
| Состояние, replay, evidence checks | `node --test test/design-state-export.test.mjs` |
| Цены комплекта | `node --test test/price-ledger.test.mjs` |
| Пул ходов поиска | `node --test test/design-search.test.mjs test/candidates.test.mjs` |
| Лимиты, jobs | `node --test test/calculation-control.test.mjs test/design-jobs.test.mjs` |
| Сравнение, откат модели | `node --test test/search-compare.test.mjs test/bench-design-search.test.mjs test/learning.test.mjs` |
| Очередь, восстановление и UI | `node --test test/training-recovery.test.mjs test/training-ui.test.mjs` |

Последние прогоны 25.11.2026: контрольная группа (calculation-control, design-state-export, price-ledger, local-packages, design-jobs, design-robustness, design-acquisition, craft-estimate, design-search) 28/28; candidates+search+price+analysis 31/31; recovery/UI 16/16. Тесты пишут временные каталоги в `research/lab/tmp-tests` и удаляют их сами.

Короткий smoke (из корня, новый каталог вывода): `node poe-db/scripts/agent.mjs design generate --request research/lab/designs/s10-auto/short-request.json --budget-calcs 24 --out research/lab/designs/smoke-<дата>`. Проверить: status done или честный partial с причиной, расчёты в лимите, selected XML и replay, SYNTHETIC цены не названы рынком, unknown не дают within_budget.

Перед интерпретацией чисел читать engine warnings, unparsed modifiers, applied supports и условия сценария. Не ослаблять обязательные гейты ради скорости.

## Ограничения пользователя

Без API моделей/ключей, новых внешних интеграций и серверов REST/MCP. Локальные CLI/файлы/PoB, ручной импорт цен. Внутренний HTTP учебного UI не удалять. UI только для владельца и управления обучением; запросы билдов — через ChatGPT/Claude Desktop с локальными инструментами; формы заказа билдов не строить. Личные билды и глобальные настройки не менять. В tracked файлах без личных данных и абсолютных путей.
