# Следующая сессия (передача 09.12.2026)

## Старт

`AGENTS.md` → `node poe-db/scripts/agent.mjs bootstrap` → этот файл → `HANDOFF.local.md` (если есть) → [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md). Карта документов — [HANDOFF.md](HANDOFF.md).

**Режим: координатор + исполнители.** Главная сессия только координирует: пишет задания и прогнозы до замеров, читает отчёты, применяет мелкую проводку и документы, прогоняет полный `node --test`, делает commit. Работу ведут отдельные сессии, **не больше 3 одновременно**, в общей папке без worktree, каждая только в своих файлах.

## Состояние

- Ветка `wp2-wp9-corpus-generator`, волны 0–2b и пакеты H, I волны 3 закоммичены; G и проводка координатора (`reference-store.mjs`, `design-workflow.mjs`, `enrichment.test.mjs`) — нет; push/PR/merge не делались. Тесты 648/648 (`node --test` из `poe-db`, ~60 с).
- Табло волны 2 (код `9ea902d`): 10/10 replay-valid, 9 request-fit, 0 certified, QA 10/10 conditional. Главный блокер — budget 10/10 (нет подтверждённых quotes). Подробно — [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md) «Где мы» и [progress/acceptance-wave2-20261209.md](progress/acceptance-wave2-20261209.md).
- Цены poe.ninja свежие на 09.12 (Currency с биржи). Main build, профиль и активная модель не менялись.

## Волна 3 — закрывается (09.12, вечер)

2b принята: D+F `e75e062` (контракт PoB v2, кэш пересчитается; slayer repro 0 → 61.5M), E `1aef778` (`strength_warnings`: deadeye, slayer). Тесты 631/631.

| Сессия | Задача | Свои файлы | Отчёт |
|---|---|---|---|
| G — код готов, итоговый замер идёт, не закоммичен | poe.ninja exact → `market_snapshot_confirmed`; rare → `craft_upper_bound_confirmed` (решения пользователя 09.12); 43 строки «нет в feed» | `price-*.mjs`, `prices-model.mjs`, `rare-craft-price.mjs`, `craft-estimate.mjs`, `design-acquisition.mjs`, `LOCAL-PRICES.md` | `progress/ninja-confirmed-20261209.md` |
| H ✓ `9dcd163` | Легальность, остаток: 14 unknown rare в активных наборах 6 задач волны 2 (`not_in_base_pool`, merged/structural, `text_not_in_3_30`, `unique_modifier_on_rare`); ложные unknown исправить в коде, настоящие — оставить; enchant-источники 3.30 требуют сети — не трогать | `item-legality*.mjs`, `item-appraise.mjs`, `build-feasibility.mjs` | `progress/legality-wave3-20261209.md` |
| I ✓ `60e0fe7` | Спасение seeds: отклонённый по ресурсам/предмету seed (deadeye Ornate Quiver; jugg `mana_not_sustained` 7.1M против выданных 0.81M; seed_notes 6 задач) чинится ограниченными ходами до fallback; gates не меняются | `design-generate.mjs`, `rare-replacement.mjs`, новый `design-seed-repair.mjs` | `progress/seed-repair-wave3-20261209.md` |

**Затем (волна 3b):** приёмка на замороженном коде (согласие есть): прогноз в private `research/lab/wave3-20261209/forecast.json` → полный `node --test` → `scoreboard run --out research/lab/benchmarks/scoreboard-wave3-<дата> --generation-calcs 160 --refinement-calcs 24 --robustness-calcs 30 --baseline research/lab/benchmarks/scoreboard-wave2-20261209` → `scoreboard qa` → `item legality`. Ожидание: первые certified (бюджет на классах G), slayer 25–54M, deadeye выше 31k.

## Волны

| Волна | Статус | Итог / что делать |
|---|---|---|
| 0 Baseline | ✓ | 7 пакетов 09.12 закоммичены, 588/588 ([итог](progress/baseline-20261209.md)) |
| 1 A/B/C | ✓ | Легальность, цена крафта, движок; 617/617 |
| 2 Приёмка | ✓ | 10/10 valid, 9 fit, 0 certified; найдена регрессия slayer |
| 2b D+F, E | ✓ | slayer, fail-rare, strength_warnings; 631/631 |
| 3 G, H, I | H, I ✓; G идёт | цены, легальность, спасение seeds; затем приёмка 3b; затем волна 4 — охват модели крафта (roadmap п. 2) |
| 4 Обучение | ждёт согласия | `learning effect run` (7a, 16 задач × 2 стороны, оценка — несколько часов), затем `learning evaluate` schema 4 и пересмотр 5 отклонённых кандидатов; код заморожен |
| 5 | по итогам | приоритеты 2–6 [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md) |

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
