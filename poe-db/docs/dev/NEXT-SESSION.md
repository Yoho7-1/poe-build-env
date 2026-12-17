# Следующая сессия (передача 17.12.2026)

## Старт

`AGENTS.md` → `node poe-db/scripts/agent.mjs bootstrap` → этот файл → `HANDOFF.local.md` (если есть) → [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md). Карта документов — [HANDOFF.md](HANDOFF.md). Исходное задание лаборатории — [archive/master-prompt.md](archive/master-prompt.md).

**Режим: одна сессия** (решение пользователя 12.12.2026). Сессия сама планирует, пишет код, тестирует и коммитит; параллельные сессии — только по просьбе пользователя.

## Назначение (не путать)

Лаборатория **собирает билд с нуля** по запросу; основа запроса — активный камень урона, остальное по желанию. Готовые билды корпуса — подсказки и мерило силы, не ответ. Редакция 4 («выдавать лучшие билды корпуса», `design recommend`) была ошибкой и отменена 12.12.

## Состояние

- Ветка `wp2-wp9-corpus-generator`; в `origin/main` она слита до `fe37249` (PR 3), более поздние коммиты не отправлены.
- План — редакция 7 (16.12): этапы A–F до К1–К8. Этап A закрыт 16.12: базовая линия board-s6b — К1 10/10, К3 медиана 0.459 (минимум 0.315), К4 измерен (пустые гнёзда камней, Pantheon, jewel), К7 ≤ 5.2 мин на задачу. B1 (мера слоёв по К3) проверен и отклонён табло, оставлены защиты ES и второго curse в ремонте маны. B2 закрыт 17.12: базовая линия `board-s9k` — К1 10/10, К3 медиана 0.458, минимум 0.323. Следующее — B2a (качество корпуса и мерила), затем B2b (самоцветы). Детали — журнал.
- Замер: табло 3b — все 7 принятых результатов были семенами; сборка с нуля 11k–334k boss DPS. Smoke после подсказок — в журнале.
- Черновики волны 5 (R replay, A `craft-analytic.mjs`, G) не подключены: private `research/lab/wave5-20261209/`.

## Как проверить за минуту

```
node poe-db/scripts/agent.mjs design hints --skill "Fireball"
node poe-db/scripts/agent.mjs design request --skill "Fireball" --require-node "Elemental Overload"
```

Smoke генератора (4 задачи, ~15 мин): `scoreboard run --out research/lab/<имя> --tasks jugg-ground-slam,occultist-essence-drain,necro-srs,saboteur-explosive-trap --baseline research/lab/benchmarks/scoreboard-wave3-20261209` (базовая линия содержит семена: сравнивать со строками «с нуля» из `generation/report.json`).

## Решения пользователя (действуют)

- Основа запроса — камень урона; класс, keystone/notable, уникальные — по желанию; «лучший» по умолчанию — баланс урона и защиты; результат — готов к игре; семя корпуса — только подсказка (12.12).
- Подтверждённая цена — датированные строки poe.ninja (`market_snapshot_confirmed`); rare и крафтовые флаконы — верхняя граница полной оценки крафта (`craft_upper_bound_confirmed`).
- С 09.12 сеть разрешена (цены poe.ninja, ссылки pobb.in/pob.codes/pastebin, каталог poebuilds.cc), сессия решает сама и записывает решения сюда или в ROADMAP. Push/PR/merge — нет.
- Обучение 7a — только по явному запросу.

## Правила, которые легко нарушить

- CLI и табло запускать **из корня проекта**. Во время табло/обучения код и данные не менять (fingerprint охватывает все файлы `poe-db/scripts`, `poe-db/ui`, `poe-db/data/*.sqlite`).
- Правка семантики `pob-worker.lua`/`pob-runtime.lua`/`pob-edit.lua`/сценариев/changes — поднять `ADAPTER_CONTRACT.version` в `pob.mjs`.
- Хост PoB занимает до ~1.5 ГБ, на компьютере могут работать другие программы: тяжёлое — по одному, полный набор тестов — `POB_HOSTS=2 node --test --test-concurrency=4`.
- Unknown не становится pass или нулём; market reference и craft estimate — не quote.
- Main build, профиль, активная модель и глобальные настройки не менять.
- Правки кода — инструментом Edit: heredoc и `node -e` в Bash теряют обратные слэши и обратные кавычки.

## Private evidence

Замеры 12.12 — `research/lab/gen-20261212/`. Полная приёмка генератора — `research/lab/benchmarks/scoreboard-wave3-20261209`. Волны 09.12 — `research/lab/wave{1,2,2b,3,4,5}-20261209/`.
