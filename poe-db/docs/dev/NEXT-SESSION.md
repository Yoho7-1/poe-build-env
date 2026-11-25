# Точка входа мастер-сессии — 25.11.2026 (после пакета 21)

Разработка продолжается по поручению пользователя. Работа закоммичена локально на ветке `wp2-wp9-corpus-generator` (без push; ветка опережает `main`). Незакоммиченные изменения других сессий не сбрасывать и не считать мусором.

## Промпт для новой мастер-сессии

> Ты мастер-сессия разработки системы в этой папке. Прочитай корневой AGENTS.md, выполни bootstrap, затем poe-db/docs/dev/NEXT-SESSION.md (этот файл) и HANDOFF.local.md рядом, если есть. Проверь `git status`, состояние сессий (раздел «Незавершённое») и UI обучения. Продолжай план из раздела «План» по порядку; пункты с пометкой «согласие» не запускай без явного ответа пользователя. Параллельные сессии запускай по правилам раздела «Параллельные сессии». Тратить меньше токенов: краткие выводы CLI, долгие прогоны в фоне, отчёты и JSONL целиком не читать. После каждого законченного пакета — краткая строка в SYSTEM-PROGRESS.md, коммит в текущую ветку, без push.

## Старт

1. Корневой AGENTS.md, `node poe-db/scripts/agent.mjs bootstrap`, этот файл, HANDOFF.local.md (если есть). Карта документов — [HANDOFF.md](HANDOFF.md).
2. `git status --short` и `git log --oneline -5`: чужие незакоммиченные файлы (см. «Незавершённое») не трогать.
3. Учебный UI: `GET http://127.0.0.1:4317/api/state` (automation, pending, активные runs). Перед правками кода на безопасной границе выключить automation штатным API (`POST /api/automation {"enabled":false}` с заголовками `x-lab-ui: 1`, `Origin: http://127.0.0.1:4317`, `Content-Type: application/json`), сохранить снимок `research/lab/ui/checks/<пакет>-before.json`, после работы вернуть прежний режим.
4. Команды и опции — только из CLI help (`agent.mjs help`, `<group> --help`); каталог команд в документах не дублировать.

## Состояние (кратко; подробно — SYSTEM-PROGRESS.md)

- После пакета 21. S7: первое реальное сравнение равного лимита — joint search improved (2/4 independent, только boss DPS), включён по умолчанию в design generate; learning оценивает модели на стабильном генераторе. S4 adaptive — opt-in, улучшение не показано. S6: `partial_flasks` по uptime из tooltip PoB. S3: Harvest, пары fossil, multimod в craftsim. Холодный пул ходов 0.85 с.
- Работает: durable jobs; replay и проверки состояния по фактам (certified строго); локальная ведомость цен и quote-requests; операции получения rare и оценки крафта (только estimated/unknown); локальный поиск по 1–4 base XML; `design robustness`; `compare run|verify|summary`; история и откат модели.
- Демонстрации на SYNTHETIC ценах (не рынок): `research/lab/designs/s11-rare/priced`, `s14-scopes/run3`, `s4-adaptive-20261125`, `s15-robustness-flasks`, `s16-certified`.

## Незавершённое на момент передачи

- Код заморожен после пакета 23 (8e965f5) ради обучения: до его итога `poe-db/scripts`, `poe-db/ui`, базы не менять.
- Обучение: сессия model-training отключена пользователем; работает фоновый `research/lab/mt/pipeline.sh` (ожидание ablate-all → resumable ablate-all → learn → baseline/candidate/evaluate). На проверке 26.11 абляции продолжают писать результаты; UI enabled, pending 0, active runs 0. Корпус 730 cards / 688 eligible / 676 families / 41 held-out. Активна исходная `b5b35fd34d122cc399252856`; новый вердикт пока неизвестен. `progress/model-training.md` содержит проверенный порядок и риски скрипта: ненулевые exit codes не останавливают следующие этапы, поэтому строка done не доказывает успех. Сверять *.out и evaluation report; отдельный accept только после accepted, с guard expected active, до правок кода. Без повторного обучения/evaluation ради результата и без отката.
- S8 run2 завершился сбоем, не ждёт lock: stage1 exit 3221225794, пустые stdout/stderr, затем ENOENT stage1/report.json из-за слепого чтения. Причина завершения дочернего процесса не установлена. Новый долгий прогон не запущен. Диагноз и план пакета — `progress/s8-e2e.md`; артефакты — `research/lab/designs/s8-e2e-20261125/run2.log`, `stage1.stdout.json`, `stage1.stderr.log`.
- Находки S8 (в навык `poe-build-design` ещё не внесены): `league` в запросе всегда отклоняется; `preferences.priority` только в локальном пути; с бюджетом и без цен rare все прототипы rejected `budget_not_verified` → фронт пуст, лидера брать из отклонённых только по бюджету; нет готового перехода «прототип → локальная доводка»; нужен авторасчёт лимита по числу прототипов и этапам.
- Automation учебного UI enabled.

26.11 пользователь попросил вынести ожидание в фон и экономить токены. Отдельный `research/lab/mt/watch.mjs` наблюдает существующий pipeline, пишет `watch-status.json`/`watch.log` и `result.md`; не запускает обучение или S8. Для accepted выполняет только штатный guard accept; для ошибки — needs_attention и сохранение freeze. Перед продолжением читать эти файлы и сверять active/processes. Документация исправлена; пакет исходных правок S8 пока не начат.

## План

1. **S8:** один реальный сквозной прогон ассистента по навыкам: design request → generate с robustness и craft_estimates → quote-requests → импорт цен пользователя → финал → RU-гайд; записать, где навык не повёл. Шаг импорта цен требует цен, записанных пользователем (без них quote-requests остаются unknown — это честный итог, не заполнять догадками).
2. **S4:** сравнение equal против adaptive на нескольких задачах с разными базами при равном лимите; включать adaptive по умолчанию только при улучшении без регрессий. Отдельно: проверить, не объясняется ли прирост joint search лишними ~27 расчётами (сравнение с равным фактическим расходом).
3. **S7/обучение:** кандидат модели на расширенном корпусе (сессия training-sources добавила ссылки) — `learning baseline|candidate|evaluate` на замороженном коде.
4. **S2/S3 по мере данных:** replay вложенных кластеров на реальном билде; цены эссенций и fossil в локальном снимке; swap Harvest без assume при появлении данных.
5. **S6:** заряды фласок от убийств/критов PoB не считает — uptime остаётся нижней границей; синхронизация metadata аур после мутаций joint search.
6. **Выпуск (согласие):** один полный `node --test`, `doctor --deep`, PR ветки в `main`, data release при изменении данных.
7. Отложено: остаток S0 (большой benchmark автоматически не повторять).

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
