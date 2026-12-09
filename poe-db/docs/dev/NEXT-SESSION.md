# Следующая сессия (передача 09.12.2026, вечер)

## Старт

`AGENTS.md` → `node poe-db/scripts/agent.mjs bootstrap` → этот файл → `HANDOFF.local.md` (если есть) → [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md). Карта документов — [HANDOFF.md](HANDOFF.md).

**Режим: координатор + исполнители.** Главная сессия только координирует: пишет задания и прогнозы до замеров, читает отчёты, применяет мелкую проводку и документы, прогоняет smoke-табло и полный `node --test`, делает commit. Работу ведут отдельные сессии, **не больше 3 одновременно**, в общей папке без worktree, каждая только в своих файлах. При старте координатор проверяет, есть ли отчёт у каждой строки текущей волны; строка без отчёта и без живой сессии считается не начатой.

## Состояние

- Ветка `wp2-wp9-corpus-generator`, всё закоммичено; push/PR/merge не делались. Тесты 650/650 (`node --test` из `poe-db`, ~55 с).
- Последняя полная приёмка — 3b (код `3ed0b09`): 7/10 valid, 6 fit, 0 certified, QA 7/7 pass ([отчёт](progress/acceptance-wave3-20261209.md)).
- Пакет L закрыт (`9a7db15`): резерв ремонта seeds больше не урезает доли seed jobs; частичное табло на 3 задачах регрессии — 3/3 valid ([отчёт](progress/regressions-wave4-20261209.md)).
- Цены poe.ninja свежие на 09.12 (Currency с биржи). Main build, профиль и активная модель не менялись.
- План пересмотрен 09.12 вечером: [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md) (P0–P7).

## Волна 4 (остаток) — по новому плану

| Сессия | Задача (ROADMAP) | Свои файлы | Отчёт |
|---|---|---|---|
| координатор | **P0:** smoke-набор и порог записать сюда (см. ниже), юнит-инварианты бюджета расчётов | `test/*`, этот файл | — |
| M | **P1:** контекст рынка в ledger при league/platform = null; флаконы → `craft_upper_bound_confirmed`; Tattoo/Runegraft из economy API; guard абсурдных верхних границ | `price-*.mjs`, `prices-model.mjs`, `fetch-economy.mjs`, `design-acquisition.mjs`, новый `flask-craft-price.mjs`, `LOCAL-PRICES.md` | `progress/prices-wave4-20261209.md` |
| N | **P3 (ограниченно):** essence/fossil по целевым модам, eldritch implicit Ember/Ichor; `structure_unknown` — только классификация | `rare-craft-price.mjs`, `craft-estimate.mjs`, `experiments/craft-lab/*`, `item-appraise.mjs` (только распознавание) | `progress/craft-coverage-wave4-20261209.md` |
| O | **P2:** замена `fail`/unknown предметов в выдаче (вкл. abyss jewel при ремонте seed); tie-break по классу цены | `design-generate.mjs`, `rare-replacement.mjs`, `design-seed-repair.mjs`, `design-kit.mjs` | `progress/priceable-delivery-wave4-*.md` |

`design-workflow.mjs` — только через проводку координатора (нужен и M, и O). Затем **P4** (координатор: три счётчика в `scoreboard.mjs`) и **приёмка 4b** с `--baseline research/lab/benchmarks/scoreboard-wave3-20261209`.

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
