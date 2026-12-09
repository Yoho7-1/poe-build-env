# Следующая сессия (передача 09.12.2026)

## Старт

`AGENTS.md` → `node poe-db/scripts/agent.mjs bootstrap` → этот файл → `HANDOFF.local.md` (если есть) → [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md). Карта документов — [HANDOFF.md](HANDOFF.md).

Режим с 09.12: **координатор + исполнители.** Координатор читает отчёты, пишет прогнозы и планы, принимает пакеты, делает commit. Работу ведут отдельные сессии, **не больше 3 одновременно**, в общей папке (без worktree), каждая только в своих файлах (таблица волны ниже).

## Состояние

- Ветка `wp2-wp9-corpus-generator`; push/PR/merge не делались.
- **Волна 0 принята (09.12):** 7 пакетов 09.12 (пп. 1–7 roadmap) и baseline закоммичены отдельными коммитами; тесты 588/588 (`node --test` из `poe-db`, ~50 с). Отчёты — `progress/*-20261209.md`, итог и остаток для волны 1 — [progress/baseline-20261209.md](progress/baseline-20261209.md).
- **Волна 1 принята (09.12):** A, B, C закоммичены; тесты 617/617. Отчёты: `progress/legality-wave1-20261209.md`, `price-wave1-20261209.md`, `engine-wave1-20261209.md`.
  - Легальность 85 rare: 57 pass / 21 unknown / 7 unavailable / 0 fail; неактивные наборы и предметы-сироты в выдаче генератора легализуются или убираются.
  - Craft estimate включает sockets/links/colours/quality; у Saboteur в request `craft_pricing: {routes: basic}` (`task_set_sha256` 2715…→3f26…). Estimated-вердикта у Saboteur нет: в локальной базе нет цен Essence/Fossil, а `colours: exact` даёт огромную верхнюю границу.
  - Кэш PoB по `ADAPTER_CONTRACT.version` (кэш не сброшен), `learning effect` (протокол 7a) готов.
- Решения координатора: `colours: exact` остаётся (честно к варианту PoB); правильный путь — оценивать только цвета гнёзд, где цвет совпадает с камнем (задача волны 4). Опции задач табло до появления цен Essence/Fossil не менять (каждая смена меняет `task_set_sha256`).
- **Волна 2 принята (09.12, код `9ea902d`, fingerprint 02617a52, `task_set_sha256` 3f26f8b5):** табло `research/lab/benchmarks/scoreboard-wave2-20261209` — 10/10 replay-valid, 9 request-fit, 0 certified, QA 10/10 conditional, 10.9 мин. Отчёт: [progress/acceptance-wave2-20261209.md](progress/acceptance-wave2-20261209.md).
  - items pass 4/10 (было 2), sockets unknown 0/10 (было 2), unavailable в активных наборах 0.
  - **Регрессия волны 1 (slayer-cyclone):** все Cyclone seeds отклонены с `main_skill_supports_below_minimum` — после легализации кольца с item-granted Vulnerability группа `Main` теряет supports, а `mainSocketGroup` указывает на другую группу; выдан fallback (Boss DPS 44.2M → 0.15M). Гипотеза по артефактам, не воспроизведена.
  - deadeye: seed с Ornate Quiver честно отклонён, выдан слабый fallback (2.2M → 31k); request-fit падение силы не видит.
  - **Главный блокер certification — budget 10/10:** все 206 позиций `variant_quote_missing`. Без датированных quotes certified = 0 при любом исходе items; источник quotes — решение пользователя.
- Локальные цены poe.ninja свежие на 09.12 (Currency — exchange overview).

## План волн

Цель серии — первая certified задача на табло без ослабления gates. Волна начинается, когда координатор принял отчёты предыдущей.

| Волна | Сессии | Что | Файлы (владение) | Готово, когда |
|---|---|---|---|---|
| 0 ✓ | 1: «Baseline» | Починить тест свежести цен; отчёт `progress/rare-replacement-20261209.md` по private-замерам; применить оставшиеся запросы на проводку из отчётов 09.12 (кроме движка и UI); полный `node --test` | все изменённые файлы 09.12 | полный набор зелёный, отчёт написан; commit делает координатор |
| 1 ✓ | A: «Легальность, остаток» | Генератор больше не выдаёт legacy implicit (проверить, закрыл ли это `legalizeBuildItems`); решатель merged lines с гибридами; масштаб магнитуды (Simplex, Heist defence, catalyst); enchant без `{enchant}`; класс предмета у Lab enchant | `item-appraise.mjs`, `item-legality*.mjs`, `build-feasibility.mjs` + их тесты | unknown по 85 rare снижается без ложных pass; замер против прогноза |
| 1 | B: «Цена и замена rare» | Bench-стоимость sockets/links/colours в craft estimate; база по ilvl; связать замену rare с craft estimate; счётчики табло и имена полей бюджета в QA; Saboteur получает estimated-вердикт или причину | `rare-craft-price.mjs`, `rare-replacement.mjs`, `craft-estimate.mjs`, `design-acquisition.mjs`, `design-generate.mjs`, `price-*.mjs`, `scoreboard*.mjs`, `experiments/craft-lab` | офлайн-замер Saboteur/jugg против прогноза; ни один estimate не стал confirmed |
| 1 | C: «Движок и обучение, инфраструктура» | Детерминированный порядок `engine_warnings`; ключ кэша по версии контракта; encounter через постоянные хосты (с проверкой равенства результатов); подпись `deferred` в UI; скрипт протокола 7a (без долгого прогона) | `pob*.mjs`, `pob-worker.lua`, `learning*.mjs`, `search-compare.mjs`, `ui/*` | контрольный набор даёт те же числа до/после; протокол 7a готов к запуску |
| 2 ✓ | 1: «Приёмка» (код заморожен) | Прогноз координатора → полный `node --test` → `scoreboard run` → `scoreboard qa` по 10 задачам | только запуск | результаты записаны против прогноза; долгий прогон — с согласия пользователя |
| 2b | до 3 | Исправления по приёмке: D — регрессия slayer (воспроизвести на `cyclone--slayer--seed`, затем исправить сохранение групп и `mainSocketGroup` при замене предмета с item-granted skill; файлы `rare-replacement.mjs`, `design-generate.mjs`, при необходимости `pob-edit`/`replace_items`); E — предупреждение табло о падении силы выданного прототипа относительно seed и прошлого табло, без изменения gates (`scoreboard*.mjs`); F — удалять из выдаваемого XML rare с `fail` в неактивных наборах и сиротах | D: slayer seeds снова проходят, Boss DPS сопоставим с 30.11 на офлайн-воспроизведении; затем повторная приёмка (волна 2 ещё раз) |
| 3 | 1–2 (код заморожен) | 7a: генератор с активной моделью против без модели; `learning evaluate` по schema 4 и пересмотр 5 отклонённых кандидатов | только запуск | решение по модели записано в lab; долгий прогон — с согласия пользователя |
| 4 | до 3 | По итогам 2–3: следующий блокер табло; цены Essence/Fossil/Resonator/Omen в fetch/refresh (`fetch-economy.mjs`, `prices-model.mjs`); цвета гнёзд по камням; 7c/7d (цель обучения, решения модели) или 7f (данные); польза Supports при сконфигурированных зарядах | по новому плану | — |

Нужны решения пользователя: сеть для сверки доступности Heist enchant / Harvest alt quality / Scourge / Crucible / Talisman / Lab enchant с нулевым весом в 3.30 (патчноуты) и для `price refresh` с новыми категориями; согласие на волны 2–3; пользовательские quotes для калибровки `k` (иначе `k` остаётся `assumed`); применять ли бюджетные замены с потерей урона (Mon'tregul's Grasp −29.4%).

## Правила для сессий-исполнителей

- Менять только файлы своей строки; нужна правка чужого файла — раздел «Запросы на проводку» в отчёте с точной правкой.
- Не делать commit, push, PR; не трогать git index. Commit делает координатор после приёмки.
- Прогноз записать до замера: private `research/lab/plan-<дата>/<пакет>-forecast.json` (или `lab predict`).
- Тесты: `node --check` и целевые тесты своих модулей; полный `node --test` — только в волнах 0 и 2.
- Долгие прогоны (табло, `learning evaluate`, `corpus ablate-all`, большие generate) и сеть — только по поручению координатора с согласия пользователя.
- Отчёт: `progress/<пакет>-<дата>.md` — что сделано, тесты, замер против прогноза, запросы на проводку, открытые вопросы.

## Правила, которые легко нарушить

- Табло и CLI запускать **из корня проекта**: `node poe-db/scripts/agent.mjs scoreboard run --out research/lab/benchmarks/<имя> --generation-calcs 160 --refinement-calcs 24 --robustness-calcs 30`. На время прогона код и данные не менять.
- Unknown не становится pass или нулём; market reference и craft estimate — не quote; positive damage Support — не «сильный Support».
- Main build, профиль, активная модель и глобальные настройки не менять.

## Private evidence

`research/lab/plan-20261209/` (прогнозы и замеры пакетов 09.12), `research/lab/request-fit-20261127/` (прогнозы, логи, `delivery-metered/manifest.json`), табло в `research/lab/benchmarks/scoreboard-item-legality-1-20261130`. Прежняя история: `research/lab/architecture-boundary-20261127/delivery-final/INDEX-RU.md`.
