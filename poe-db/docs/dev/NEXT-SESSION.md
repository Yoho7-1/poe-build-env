# Следующая сессия (передача 09.12.2026)

## Старт

`AGENTS.md` → `node poe-db/scripts/agent.mjs bootstrap` → этот файл → `HANDOFF.local.md` (если есть) → [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md). Карта документов — [HANDOFF.md](HANDOFF.md).

**Режим: координатор + исполнители.** Главная сессия только координирует: пишет задания и прогнозы до замеров, читает отчёты, применяет мелкую проводку и документы, прогоняет полный `node --test`, делает commit. Работу ведут отдельные сессии, **не больше 3 одновременно**, в общей папке без worktree, каждая только в своих файлах.

## Состояние

- Ветка `wp2-wp9-corpus-generator`, всё закоммичено до волны 4; push/PR/merge не делались. Тесты 649/649 (`node --test` из `poe-db`, ~60 с).
- Последнее табло — 3b (код `3ed0b09`): 7/10 valid, 6 fit, 0 certified, QA 7/7 pass. [Отчёт](progress/acceptance-wave3-20261209.md).
- Цены poe.ninja свежие на 09.12 (Currency с биржи). Main build, профиль и активная модель не менялись.

## Волна 4 — в работе (план 09.12 после приёмки 3b)

Волна 3 закрыта: G `3ed0b09`, H `9dcd163`, I `60e0fe7`; тесты 649/649. Приёмка 3b: 7/10 valid, 0 certified, QA 7/7 pass. Сила выросла: slayer 44.2M, jugg 4.74M, deadeye 1.88M. Регрессии — 3 задачи `no_prototype`, подтверждение poe.ninja не работает без league в request. [Отчёт](progress/acceptance-wave3-20261209.md).

| Сессия | Задача | Свои файлы | Отчёт |
|---|---|---|---|
| L | Регрессии генератора: occultist seed (мана −114.9/s, в волне 2 держалась), supports source-3 1 → 0 (necro, elem), замена недоступного abyss jewel при ремонте seed, `requirements_unmet` у scratch elem. Воспроизвести на волнах 2 и 3b, найти причину (контракт v2 в worker, легализация, резерв ремонта), исправить, тест | `pob-worker.lua`, `pob.mjs`, `pob-edit.lua`, `design-generate.mjs`, `rare-replacement.mjs`, `design-seed-repair.mjs` | `progress/regressions-wave4-20261209.md` |
| M | Цены: контекст рынка из локальной базы в ledger при league/platform = null (как в `marketReferences`); флаконы (база у NPC, Glassblower's Bauble, Instilling Orb, alteration/augment) — `craft_upper_bound_confirmed`; Tattoo/Runegraft в feed, если есть в economy API; проверка абсурдных верхних границ (до 3·10¹¹) | `price-*.mjs`, `prices-model.mjs`, `fetch-economy.mjs`, `design-workflow.mjs`, `design-acquisition.mjs`, новый `flask-craft-price.mjs`, `LOCAL-PRICES.md` | `progress/prices-wave4-20261209.md` |
| N | Охват модели крафта rare: `no_success_in_episodes` (37 — маршруты essence/fossil по целевым модам, alt-regal-exalt, больше эпизодов там, где это окупается), eldritch implicit Ember/Ichor (20), разбор `structure_unknown` (14) | `rare-craft-price.mjs`, `craft-estimate.mjs`, `experiments/craft-lab/*`, `item-appraise.mjs` (только распознавание) | `progress/craft-coverage-wave4-20261209.md` |

**Затем (4b):** приёмка на замороженном коде с `--baseline research/lab/benchmarks/scoreboard-wave3-20261209`. Цель: 10/10 valid, первые budget-confirmed и certified.

## Волны

| Волна | Статус | Итог / что делать |
|---|---|---|
| 0 Baseline | ✓ | 7 пакетов 09.12 закоммичены, 588/588 ([итог](progress/baseline-20261209.md)) |
| 1 A/B/C | ✓ | Легальность, цена крафта, движок; 617/617 |
| 2 Приёмка | ✓ | 10/10 valid, 9 fit, 0 certified; найдена регрессия slayer |
| 2b D+F, E | ✓ | slayer, fail-rare, strength_warnings; 631/631 |
| 3 G, H, I + 3b | ✓ | 7/10 valid, 0 certified, сила выросла; регрессии 3 no_prototype |
| 4 L, M, N | идёт | регрессии, цены и флаконы, охват крафта; затем приёмка 4b |
| 5 Обучение | после 4b (согласие есть) | `learning effect run` (7a, 16 задач × 2 стороны, оценка — несколько часов), затем `learning evaluate` schema 4 и пересмотр 5 отклонённых кандидатов; код заморожен |
| 6 | по итогам | приоритеты 2–6 [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md) |

**Решение пользователя 09.12:** источник подтверждённой цены — датированные цены poe.ninja (отдельный класс, не quote пользователя); пакет G (волна 3). Замер волны 2: из 206 позиций poe.ninja покрывает 44 (unique/gem), 43 «нет в feed», 119 — rare/трансформации дерева без цены в любой задаче (7–38 на задачу), поэтому одно это решение certified не даёт.

**Решение пользователя 09.12 (rare):** стоимость rare подтверждается верхней границей полной оценки крафта с отдельным классом и видимой пометкой в certified (явное ослабление gate; `k` пока `assumed`); неполные оценки остаются unknown. Входит в пакет G.

**Решения 09.12 (вечер):** пользователь разрешил сеть и передал координатору право решать без вопросов. Координатор решил: магические/обычные флаконы — тем же классом `craft_upper_bound_confirmed` (крафт, как rare); трансформации дерева — через poe.ninja, если источник — предмет с exact-строкой, иначе unknown; H сверяет enchant-источники 3.30 по официальным patch notes и poewiki; G добавляет категории Essence/Fossil/Resonator/Omen и делает `price refresh`. Проводка координатора: `reference-store.mjs` (курс Divine как в расчётах), `design-workflow.mjs` (request в `marketReferences`, разбивка подтверждённой суммы в гайде).

**Остаётся на будущее:** сеть для сверки по патчноутам 3.30 и для `price refresh` с категориями Essence/Fossil; quotes для калибровки `k`; применять ли бюджетные замены с потерей урона; согласие на волну 3.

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
