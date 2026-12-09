# Следующая сессия (передача 09.12.2026, вечер)

## Старт

`AGENTS.md` → `node poe-db/scripts/agent.mjs bootstrap` → этот файл → `HANDOFF.local.md` (если есть) → [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md). Карта документов — [HANDOFF.md](HANDOFF.md).

**Режим: координатор + исполнители.** Главная сессия только координирует: пишет задания и прогнозы до замеров, читает отчёты, применяет мелкую проводку и документы, прогоняет smoke-табло и полный `node --test`, делает commit. Работу ведут отдельные сессии, **не больше 3 одновременно**, в общей папке без worktree, каждая только в своих файлах. При старте координатор проверяет, есть ли отчёт у каждой строки текущей волны; строка без отчёта и без живой сессии считается не начатой.

## Состояние

- Ветка `wp2-wp9-corpus-generator`, всё закоммичено; push/PR/merge не делались. Тесты 676/676 (`node --test` из `poe-db`, ~60 с), craft-lab 38/38.
- Последняя полная приёмка — 3b (код `3ed0b09`): 7/10 valid, 6 fit, 0 certified, QA 7/7 pass ([отчёт](progress/acceptance-wave3-20261209.md)).
- Пакет L закрыт (`9a7db15`): резерв ремонта seeds больше не урезает доли seed jobs; частичное табло на 3 задачах регрессии — 3/3 valid ([отчёт](progress/regressions-wave4-20261209.md)).
- Цены poe.ninja свежие на 09.12 (Currency с биржи). Main build, профиль и активная модель не менялись.
- Волна 4 M/N/O закоммичена (`6d41412`, `720acd9`, `8d5db5b`, проводка `8298e6a`), P0-инварианты `6d4ffcd`. Офлайн: unknown цен на 3b 201 → 89 (M); rare с полной оценкой крафта на волне 2 10 → 15/88 (N); abyss jewel elem легализуется без PoB (O). Идёт smoke-табло (private `research/lab/wave4-20261209/smoke-mno`).
- План пересмотрен 09.12 вечером: [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md) (P0–P7).

## Волна 5 — фаза A плана редакции 3 (код, без долгих прогонов)

| Сессия | Пакет (ROADMAP) | Свои файлы | Отчёт |
|---|---|---|---|
| R | Replay и табло, P4 | `scoreboard*.mjs`, новый `scoreboard-replay.mjs`, группа `scoreboard` в `agent.mjs`, свои тесты | `progress/replay-wave5-20261209.md` |
| A | Аналитический крафт | новый `craft-analytic.mjs`, `rare-craft-price.mjs`, `craft-estimate.mjs`, `flask-craft-price.mjs`, `experiments/craft-lab/*`, свои тесты | `progress/craft-analytic-wave5-20261209.md` |
| G | Генератор-остаток | `design-generate.mjs`, `design-seed-repair.mjs`, `rare-replacement.mjs`, `analysis-candidates.mjs`, `design-acquisition.mjs`, `item-builder.mjs`, свои тесты | `progress/generator-wave5-20261209.md` |
| координатор | Слой агента-сборщика | `.agents/skills/*`, `docs/BUILDING.md`, `design-workflow.mjs` (проводка) | — |

**Заморозка на время smoke-табло волны 4** (`research/lab/wave4-20261209/smoke-mno`): до сообщения координатора «код разморожен» — только новые файлы (не импортируемые существующим кодом) и прогнозы; существующие файлы в `poe-db/scripts`, `poe-db/ui`, `poe-db/experiments`, `poe-db/data` не менять.

### Smoke-табло (P0)

Из корня проекта, ~3 мин, private `research/lab/<волна>/smoke-<пакет>`:

```
node poe-db/scripts/agent.mjs scoreboard run --out research/lab/<волна>/smoke-<пакет> --tasks jugg-ground-slam,occultist-essence-drain,necro-srs,saboteur-explosive-trap --baseline research/lab/benchmarks/scoreboard-wave3-20261209
```

Порог: valid и request-fit не хуже baseline на этих задачах; падение Boss DPS > 4× — разбирать до commit. Обязательно для пакетов, меняющих генератор, PoB-адаптер, легализацию или цены.

## История волн 09.12

| Волна | Итог |
|---|---|
| 0 | 7 пакетов параллельных сессий, 588/588 ([итог](archive/progress-20261209/baseline-20261209.md)) |
| 1 A/B/C | легальность, цена крафта, движок; 617/617 |
| 2 | приёмка: 10/10 valid, 9 fit, 0 certified; регрессия slayer |
| 2b D+F, E | slayer, fail-rare, `strength_warnings`; 631/631 |
| 3 G, H, I + 3b | цены poe.ninja, enchant 3.30, ремонт seeds; 7/10 valid, сила выросла |
| 4 L | регрессии 3b исправлены (3/3 на частичном табло); 650/650 |
| 4 M, N, O | цены (рынок в ledger, флаконы, Tattoo), крафт rare, выдача оцениваемых предметов; 676/676 |

## Решения пользователя (действуют)

- Подтверждённая цена — датированные строки poe.ninja (`market_snapshot_confirmed`, отдельный класс, не quote пользователя).
- Rare и крафтовые флаконы — верхняя граница полной оценки крафта (`craft_upper_bound_confirmed`, `k` assumed, видимая пометка); неполные оценки остаются unknown.
- С 09.12 сеть разрешена, координатор решает сам и записывает решения сюда или в ROADMAP. Push/PR/merge — нет.
- Обучение 7a — согласие есть, но запуск только по критерию P7.

## Правила для сессий-исполнителей

- Менять только файлы своей строки; правка чужого файла — раздел «Запросы на проводку» в отчёте с точной правкой.
- Не делать commit, push, PR; не трогать git index.
- Прогноз записать до замера: private `research/lab/<волна>-<дата>/<пакет>-forecast.json` (или `lab predict`).
- Тесты: `node --check` и целевые тесты своих модулей; smoke-табло и полный `node --test` — координатор.
- Долгие прогоны (полное табло, `learning evaluate`/`effect`, `corpus ablate-all`, большие generate) — только по поручению координатора.
- Отчёт `progress/<пакет>-<дата>.md` писать **по ходу** (сессия может оборваться): что сделано, тесты, замер против прогноза, запросы на проводку, открытые вопросы.

## Правила, которые легко нарушить

- Табло и CLI запускать **из корня проекта**. На время прогона код и данные не менять (fingerprint охватывает `poe-db/scripts`, `poe-db/ui`, `poe-db/data/*.sqlite`).
- Правка семантики `pob-worker.lua`/`pob-runtime.lua`/`pob-edit.lua`/сценариев/changes — поднять `ADAPTER_CONTRACT.version` в `pob.mjs` (кэш пересчитается).
- Unknown не становится pass или нулём; market reference и craft estimate — не quote; positive damage Support — не «сильный Support».
- Main build, профиль, активная модель и глобальные настройки не менять.

## Private evidence

Полные приёмки: `research/lab/benchmarks/scoreboard-wave3-20261209` (последняя), `scoreboard-wave2-20261209`, `scoreboard-item-legality-1-20261130`, `scoreboard-refinement-path-20261130`. Волны: `research/lab/wave{1,2,2b,3,4}-20261209/`, прогнозы пакетов 09.12 — `research/lab/plan-20261209/`. История до 30.11 — `research/lab/request-fit-20261127/`, `research/lab/architecture-boundary-20261127/delivery-final/INDEX-RU.md`; промежуточные табло 25–30.11 удалены 09.12 (выводы — в `archive/`).
