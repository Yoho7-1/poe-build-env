# Следующая сессия (передача 09.12.2026)

## Старт

`AGENTS.md` → `node poe-db/scripts/agent.mjs bootstrap` → этот файл → `HANDOFF.local.md` (если есть) → [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md). Карта документов — [HANDOFF.md](HANDOFF.md).

**Режим: координатор + исполнители.** Главная сессия только координирует: пишет задания и прогнозы до замеров, читает отчёты, применяет мелкую проводку и документы, прогоняет полный `node --test`, делает commit. Работу ведут отдельные сессии, **не больше 3 одновременно**, в общей папке без worktree, каждая только в своих файлах.

## Состояние

- Ветка `wp2-wp9-corpus-generator`, код волн 0–2 и реорганизация документов закоммичены; push/PR/merge не делались. Тесты 617/617 (`node --test` из `poe-db`, ~50 с).
- Табло волны 2 (код `9ea902d`): 10/10 replay-valid, 9 request-fit, 0 certified, QA 10/10 conditional. Главный блокер — budget 10/10 (нет подтверждённых quotes). Подробно — [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md) «Где мы» и [progress/acceptance-wave2-20261209.md](progress/acceptance-wave2-20261209.md).
- Цены poe.ninja свежие на 09.12 (Currency с биржи). Main build, профиль и активная модель не менялись.

## Волна 2b — в работе на момент передачи

| Сессия | Задача | Свои файлы | Отчёт |
|---|---|---|---|
| D+F | Регрессия slayer-cyclone (seeds теряют supports главного линка и `mainSocketGroup` после легализации кольца с item-granted skill): воспроизвести, исправить, тест; убрать rare с `fail` из неактивных наборов и сирот | `rare-replacement.mjs`, `design-generate.mjs`, при необходимости `pob-edit`/`replace_items` (с подъёмом `ADAPTER_CONTRACT.version`) | `progress/slayer-fix-wave2b-20261209.md` |
| E | Информационное `strength_warnings` на табло: выданный прототип против seeds и против прошлого табло; gates не меняются | `scoreboard.mjs`, `scoreboard-qa.mjs` | `progress/strength-warning-wave2b-20261209.md` |

**Что сделать координатору, когда отчёты есть:**
1. Если отчёта нет, а файлы изменены, — сессия оборвалась: проверить `git status`, прочитать private `research/lab/wave2b-20261209/`, решить, дописать или перезапустить пакет новой сессией.
2. Прочитать отчёты, применить «Запросы на проводку», `node --check`, полный `node --test`, commit по пакетам.
3. Записать прогноз в private `research/lab/wave2c-20261209/forecast.json` (ожидание: slayer снова выдаёт seed с Boss DPS порядка 25–54M; предупреждение силы у deadeye; остальное как в волне 2) и запустить повторную приёмку отдельной сессией: `scoreboard run --out research/lab/benchmarks/scoreboard-wave2c-<дата> --generation-calcs 160 --refinement-calcs 24 --robustness-calcs 30`, затем `scoreboard qa --dir …` (все 10) и `item legality …`. Согласие пользователя на эту повторную приёмку получено 09.12.

## Волны

| Волна | Статус | Итог / что делать |
|---|---|---|
| 0 Baseline | ✓ | 7 пакетов 09.12 закоммичены, 588/588 ([итог](progress/baseline-20261209.md)) |
| 1 A/B/C | ✓ | Легальность, цена крафта, движок; 617/617 |
| 2 Приёмка | ✓ | 10/10 valid, 9 fit, 0 certified; найдена регрессия slayer |
| 2b D+F, E | идёт | см. выше |
| 2c Повторная приёмка | после 2b | согласие есть |
| 3 Обучение | ждёт согласия | `learning effect run` (7a, 16 задач × 2 стороны, оценка — несколько часов), затем `learning evaluate` schema 4 и пересмотр 5 отклонённых кандидатов; код заморожен |
| 4 | по итогам | приоритеты 2–6 [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md) |

**Решение пользователя 09.12:** источник подтверждённой цены — датированные цены poe.ninja (отдельный класс, не quote пользователя); пакет G после волны 2b (владеет `scoreboard*.mjs` после E). Замер волны 2: из 206 позиций poe.ninja покрывает 44 (unique/gem), 43 «нет в feed», 119 — rare/трансформации дерева без цены в любой задаче (7–38 на задачу), поэтому одно это решение certified не даёт.

**Решение пользователя 09.12 (rare):** стоимость rare подтверждается верхней границей полной оценки крафта с отдельным классом и видимой пометкой в certified (явное ослабление gate; `k` пока `assumed`); неполные оценки остаются unknown. Входит в пакет G.

**Нужны решения пользователя:** сеть для сверки по патчноутам 3.30 и для `price refresh` с категориями Essence/Fossil; quotes для калибровки `k`; применять ли бюджетные замены с потерей урона; согласие на волну 3.

## Правила для сессий-исполнителей

- Менять только файлы своей строки; правка чужого файла — раздел «Запросы на проводку» в отчёте с точной правкой.
- Не делать commit, push, PR; не трогать git index.
- Прогноз записать до замера: private `research/lab/<волна>-<дата>/<пакет>-forecast.json` (или `lab predict`).
- Тесты: `node --check` и целевые тесты своих модулей; полный `node --test` делает координатор.
- Долгие прогоны (табло, `learning evaluate`/`effect`, `corpus ablate-all`, большие generate) и сеть — только по поручению координатора с согласия пользователя.
- Отчёт: `progress/<пакет>-<дата>.md` — что сделано, тесты, замер против прогноза, запросы на проводку, открытые вопросы. Сессия может оборваться на лимитах: отчёт писать по ходу, а не только в конце.

## Правила, которые легко нарушить

- Табло и CLI запускать **из корня проекта**. На время прогона код и данные не менять (fingerprint охватывает `poe-db/scripts`, `poe-db/ui`, `poe-db/data/*.sqlite`).
- Правка семантики `pob-worker.lua`/`pob-runtime.lua`/`pob-edit.lua`/сценариев/changes — поднять `ADAPTER_CONTRACT.version` в `pob.mjs` (кэш пересчитается).
- Unknown не становится pass или нулём; market reference и craft estimate — не quote; positive damage Support — не «сильный Support».
- Main build, профиль, активная модель и глобальные настройки не менять. Commits законченных пакетов в текущую ветку разрешены; push/PR/merge — нет.

## Private evidence

`research/lab/benchmarks/scoreboard-wave2-20261209` (последнее табло), `research/lab/wave2-20261209/` (прогноз, QA, legality, логи), `research/lab/wave1-20261209/`, `research/lab/plan-20261209/` (прогнозы и замеры пакетов 09.12), `research/lab/benchmarks/scoreboard-item-legality-1-20261130` (табло 30.11 для сравнения). Прежняя история — `research/lab/request-fit-20261127/`, `research/lab/architecture-boundary-20261127/delivery-final/INDEX-RU.md`.
