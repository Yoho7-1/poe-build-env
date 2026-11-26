# Точка входа мастер-сессии — 26.11.2026 (после пакета 26)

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

- Пакет 25 feasibility/budget внедрён: quotes/manifest v2, общий delivery gate, физические Links/colors, structural fail/unknown, copies/swaps и craft recovery. Legacy v1 не мигрировать переименованием schema/hash: нужны новые записанные наблюдения. Целевые проверки прошли; shared contracts/SHA и доказательства — `progress/audit-feasibility-budget-20261126.md`. Search-пакет 26 внедрён поверх пакета 25; monetary normaliseChanges сохраняет physical sockets. Staging patches superseded, повторно не применять. Подробности и реальные omitted — progress/audit-search-synergies-20261126.md.

- Обучение завершено 26.11, 02:29 МСК, freeze снят. Старый pipeline упал на настоящем overlap: 25/41 held-out карточек (6/10 validation) попали в training. XML/manifest не менялись. Исправлены общие reservations в импорте/обучении и полный preflight manifest до truths; данные и старые отчёты сохранены.
- Один исправленный evaluation: кандидат `f462671f6d260767dc78dc43` (657 builds / 49 678 components) **rejected**. Validation 10 builds / 145 components, accuracy 0.689655 → 0.675862, macro-F1 0.528442 → 0.521832; регрессии items/supports/skills и генератора Elementalist/Deadeye. Quality control pass, fingerprint совпал. Active остался `b5b35fd34d122cc399252856`, checksum проверен. Прирост качества не доказан. Это reused validation, не независимый final test. Подробности — `progress/model-training.md`, evidence — `research/lab/mt/repair-20261126/` и `research/lab/learning/evaluations/f462671f6d260767dc78dc43.json`.
- S8 run2 завершился сбоем, не ждёт lock: stage1 exit 3221225794, пустые stdout/stderr, затем ENOENT stage1/report.json из-за слепого чтения. Причина завершения дочернего процесса не установлена. Новый долгий прогон не запущен. Диагноз и план пакета — `progress/s8-e2e.md`; артефакты — `research/lab/designs/s8-e2e-20261125/run2.log`, `stage1.stdout.json`, `stage1.stderr.log`.
- Находки S8 (в навык `poe-build-design` ещё не внесены): `league` раньше отклонялась (исправлено пакетом 25: теперь это quote-market constraint, не доказательство availability); `preferences.priority` только в локальном пути; с бюджетом и без цен rare все прототипы rejected `budget_not_verified` → фронт пуст, лидера брать из отклонённых только по бюджету; нет готового перехода «прототип → локальная доводка»; нужен авторасчёт лимита по числу прототипов и этапам.
- Automation учебного UI enabled.

Фоновое ожидание и исправленный цикл закончены: `research/lab/mt/watch-status.json` и `result.md` содержат terminal rejected, source_freeze=false. Операционный lease и активные вычисления отсутствуют. Automation восстановлен enabled=true, pending 0, active runs 0 (`training-repair-after.json`). Локальный pipeline прекращает цикл при ненулевом rc и не перезаписывает старые результаты; watcher больше не привязан к PID и фиксированному active ID. S8 и чужие staged patches в этот цикл не включались; два чужих audit progress файла оставлены без изменений.

Пакет 26: 34 уникальные целевые проверки, включая automatic local + joint search/delivery/XML smoke; нового обучения/benchmark нет. Следующий шаг — S8 и проверка сквозного ассистента; quality improvement поиска этим smoke не доказан.

## План

1. **S8:** один реальный сквозной прогон ассистента по навыкам: design request → generate с robustness и craft_estimates → quote-requests → импорт цен пользователя → финал → RU-гайд; записать, где навык не повёл. Шаг импорта цен требует цен, записанных пользователем (без них quote-requests остаются unknown — это честный итог, не заполнять догадками).
2. **S4:** сравнение equal против adaptive на нескольких задачах с разными базами при равном лимите; включать adaptive по умолчанию только при улучшении без регрессий. Отдельно: проверить, не объясняется ли прирост joint search лишними ~27 расчётами (сравнение с равным фактическим расходом).
3. **S7/обучение:** цикл расширенного корпуса закончен rejected; не повторять ради acceptance. Следующий эксперимент требует отдельной гипотезы о регрессиях и нового зафиксированного протокола; текущую активную модель сохранить.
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

Пакет 25 завершён: UI listener/supervisor восстановлен, automation enabled=true, pending/active=0; обучение terminal rejected, active прежний. Следующий этап — согласованная интеграция search поверх live feasibility contracts; старые staged shared файлы целиком не копировать.
