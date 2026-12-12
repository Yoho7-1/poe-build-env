# Следующая сессия (передача 12.12.2026)

## Старт

`AGENTS.md` → `node poe-db/scripts/agent.mjs bootstrap` → этот файл → `HANDOFF.local.md` (если есть) → [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md). Карта документов — [HANDOFF.md](HANDOFF.md).

**Режим: одна сессия** (решение пользователя 12.12.2026). Сессия сама планирует, пишет код, тестирует и коммитит; параллельные сессии — только по просьбе пользователя. Схема «координатор + исполнители» (волны 0–5) — в архиве плана.

## Состояние

- Ветка `wp2-wp9-corpus-generator`; push/PR/merge не делались.
- План — редакция 4 «продукт сначала». Фазы 1–3 сделаны 12.12: `design recommend` (подбор лучших реальных билдов корпуса под запрос, `--verify K` на стандартных встречах T16), `design deliver` (пакет: XML, код PoB, встречи, пробелы, ledger, легальность, `guide-RU.md`), навык `poe-build-design` и `BUILDING.md` переписаны под путь «запрос → recommend → deliver → адаптация».
- Фаза 4: цены poe.ninja обновлены 12.12; корпус пополнен нативными билдами 3.30 из poebuilds.cc (`research/lab/sources/poebuilds-330-20261212/`, итог импорта — в журнале).
- Фаза 5: сквозная проверка на 10 нейтральных задачах — [отчёт](progress/product-e2e-20261212.md).
- Черновики волны 5 (R replay, A `craft-analytic.mjs`, G) не подключены: private `research/lab/wave5-20261209/`, диагнозы — `progress/*-wave5-20261209.md`.

## Как проверить продукт за минуту

```
node poe-db/scripts/agent.mjs design recommend --text "cyclone slayer" --budget 30div --verify 3 --limit 5
node poe-db/scripts/agent.mjs design deliver --card <card из вывода> --out research/lab/product-<дата>/<имя>
```

Первый запуск после нового снимка цен пересобирает индекс цен корпуса (~1 мин), дальше < 1 с.

## Решения пользователя (действуют)

- Подтверждённая цена — датированные строки poe.ninja (`market_snapshot_confirmed`); rare и крафтовые флаконы — верхняя граница полной оценки крафта (`craft_upper_bound_confirmed`).
- В подборе (recommend/deliver) цена — нижняя граница: подтверждённые строки + `unique_variant_match`/`unique_floor`; это не подтверждение бюджета (решение сессии 12.12, записано в BUILDING.md).
- С 09.12 сеть разрешена (цены poe.ninja, ссылки pobb.in/pob.codes/pastebin, каталог poebuilds.cc), сессия решает сама и записывает решения сюда или в ROADMAP. Push/PR/merge — нет.
- Обучение 7a — только по явному запросу.

## Правила, которые легко нарушить

- CLI и табло запускать **из корня проекта**. Во время табло/обучения код и данные не менять (fingerprint охватывает все файлы `poe-db/scripts`, `poe-db/ui`, `poe-db/data/*.sqlite`).
- Правка семантики `pob-worker.lua`/`pob-runtime.lua`/`pob-edit.lua`/сценариев/changes — поднять `ADAPTER_CONTRACT.version` в `pob.mjs`.
- Unknown не становится pass или нулём; market reference и craft estimate — не quote.
- Main build, профиль, активная модель и глобальные настройки не менять.
- Bash-heredoc с `node -` теряет обратные слэши в регулярных выражениях: правки кода — инструментом Edit.

## Private evidence

Сквозная проверка 12.12 — `research/lab/product-20261212/`. Полные приёмки генератора: `research/lab/benchmarks/scoreboard-wave3-20261209` (последняя). Волны 09.12 — `research/lab/wave{1,2,2b,3,4,5}-20261209/`.
