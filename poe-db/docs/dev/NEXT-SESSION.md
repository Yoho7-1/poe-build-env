# Следующая сессия (редакция 9)

## Старт

`AGENTS.md` → `node poe-db/scripts/agent.mjs bootstrap` → этот файл → `HANDOFF.local.md` (если есть) → [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md). Карта документов — [HANDOFF.md](HANDOFF.md). Исходное задание лаборатории — [archive/master-prompt.md](archive/master-prompt.md).

**Режим: одна сессия** (решение пользователя 12.12.2026). Сессия сама планирует, пишет код, тестирует и коммитит; параллельные сессии — только по просьбе пользователя.

## Назначение (не путать)

Лаборатория **собирает билд с нуля** по запросу; основа запроса — активный камень урона, остальное по желанию. Готовые билды корпуса — подсказки и мерило силы, не ответ. Редакция 4 («выдавать лучшие билды корпуса», `design recommend`) была ошибкой и отменена 12.12.

## Состояние

- **Поиск по компонентам**. См. [контракт и воспроизведение](COMPONENT-SEARCH.md). В `research/lab/objectives-v1/` сохранены manifest, audit-RU.md, result-RU.md, final-comparison.json и pairs-vigour/closest.xml. Последний файл не прошёл числовые минимумы. Два старта с технической ошибкой вынесены в pilot. Шесть задач известны разработчику, исключить из независимой приёмки и обучения. Отдельно запросить архив vigour95 для точного сопоставления исторических 684 расчётов, если он появится.
- **Следующий эксперимент**. Заморозить новые задачи с EHP и Maximum Hit до запуска. Сравнить обычный отбор с сохранением защитного варианта при тех же лимитах. На малом бюджете один компонент выигрывал ценой EHP в четырёх случаях из пяти. Проверить перенос Resistance между слотами после ресурсного ремонта и происхождение Cluster Jewels. H1c остаётся отдельной приёмкой.

- **21.12, следующий шаг** — H1c на пяти новых задачах с прогнозом до запуска, 600/24/30, seed none. H1b на ce8d467 дал 3/5. Два исправления проверены отдельно, повторное использование этих задач для независимой приёмки исключено. Подробности в SYSTEM-PROGRESS. Остаются Dual Strike, RF и слабые ориентиры.

- Ветка `wp2-wp9-corpus-generator`; в `origin/main` она слита до `fe37249` (PR 3), более поздние коммиты не отправлены.
- Сначала скорость при неизменном поиске, затем надёжный выбор и проверка победителя. Действующий порядок в SYSTEM-ROADMAP.md. Исторический план A–F отложен.
- Последний найденный полный прогон — board-s10a (разработка B2a). 10/10 replay, 9/10 request_fit, 0/10 certified. Медиана К3 0.902, шесть слабых ориентиров. Нельзя напрямую сравнивать с 0.4575 из board-s9k без фиксации знаменателей. Рабочие правки B2a при начале аудита не закоммичены.
- Commit `d5bb41b` сохраняет B2a после полного регрессионного набора 736/736. Commit `db56471` добавляет opt-in post-generation optimization и progression delivery. Commit `51ae0c6` сохраняет four-task smoke. `design workflow --deliver` добавляет единый пакет выдачи, targeted tests 33/33 и полный regression 739/739. Реальный Ground Slam smoke создал delivery package, цены остались `unconfirmed` без dated quotes. Optimizer gate smoke добавил `optimization/gate.json`; delivery gate eligible, ledger unknown, robustness отдельно `not_checked` без mandatory criteria. Full ten-task scoreboard завершён: 10/10 replay-valid, 9/10 request-fit, median ratio 0.902, 0/10 certified. Следующий шаг — held-out 5 задач, затем игровая проверка через `observe`.
- Воспроизводимая проблема — поле balanced пропадает между generation и workflow. Проверить перестановки кандидатов, работу utility при дефиците Mana, различать replay и готовность. Детали и результаты изменений в SYSTEM-PROGRESS.md.
- Повторный аудит 20.12.2026 сохранён в `research/lab/project-review/review-20261220.md`. Инженерная база готова, основные блокеры рабочего состояния — 184 unknown price positions, 7/10 robustness not_checked, payment warning у Cyclone, weak yardsticks и отсутствие held-out и игровой проверки.
- Актуальный порядок работ — held-out 5 задач → обязательные robustness criteria → датированные цены и craft upper bounds → Cyclone resource resolution → 3–5 разнообразных архитектур → exhaustive micro-benchmarks → full progression → один игровой `observe`.
- Held-out manifest уже заморожен в `research/lab/project-review/heldout-20261220.json`. Выбраны Ball Lightning of Orbiting, Righteous Fire, Summon Holy Relic of Conviction, Dual Strike of Ambidexterity и Viper Strike of the Mamba. До запуска этого набора генератор и policy не менять.
- Held-out run3 повторил замороженный набор в `research/lab/project-review/heldout-20261220-run3` на commit `587cf50` с теми же условиями: level 95, T16, minimum life 4000, generation 600, refinement 24, robustness 30, seed none. Итог снова 3/5 replay-valid и request-fit, 2/5 не прошли выдачу. Три успешных XML совпали с run2 по hash и supports. Righteous Fire повторил `item_forbids_sockets`, превышение sockets и utility resource payment fail. Dual Strike снова остановился после 4 screening calculations с `viable: 0`. H1 не пройден.
- Run3 установил общий дефект до repair: для Righteous Fire screening допускает один архитектурный кандидат, который затем отклоняется delivery gate, а для Dual Strike все три screened rows имеют `screen_dps: 0` и не создают архитектуру. Следующий шаг — отдельный независимый held-out manifest, замороженный до правки, и измерение того, что screening даёт repairable candidates для melee и ресурсных DoT. Предлагаемый пул для нового набора: `Ice Shot of Penetration` (Elementalist, hit), `Creeping Frost of Floes` (Elementalist, skill DoT), `Lacerate` (Gladiator, bleed), `Exsanguinate` (Trickster, physical DoT/skill hit) и `Summon Raging Spirit of Enormity` (Necromancer, minion hit). Эти карточки не входили в run2/run3. Зафиксировать их IDs из held-out cards, requests и прогнозы перед следующим запуском.
- Аудит и repair-пакет 21.12.2026 на commit `57350c1`: `doctor --deep` ready, полный regression **743/743**, targeted **12/12**. Screening теперь распознаёт `too many gems`/`no sockets`, architecture repair применяется также к scratch, а socket-forbid item issues передаются в replacement. RF smoke `research/lab/project-review/repair-20261221-rf9` доказал частичное устранение socket failure и сократил Life self-degen до `-7/s`, но остался `rejected` по resource gate. H1 не сертифицирован.
- Воспроизводимая проблема с потерей balanced между generation и workflow проверена на сохранённых парах и устранена в handoff восстановлением старых отчётов. Остаточные продуктовые блокеры описаны в повторном аудите. Детали находятся в SYSTEM-PROGRESS.md.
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
- Сеть только по запросу пользователя и по правилам AGENTS.md. Разовая публикация тестовой версии на GitHub разрешена 21.12.2026.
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

## Сессия 21.12.2026 — held-out screening/resource repair

Аудит held-out run2 подтвердил два ранних дефекта. Screening пропускал PoB-кандидаты с structural/payment warnings, из-за чего melee и dual-wield варианты терялись до repair. Delivery gate сохранял только агрегированное payment warning. Добавлены `screenResourceFailure`, обязательное отклонение screening-кандидатов с требованиями или оплатой, разбор всех utility skills в предупреждении и fail-closed код `item_forbids_sockets` для уникальных предметов, запрещающих модификацию обязательных sockets. Targeted tests: 38/38.

Полный root `node --test` после исключения draft-файла из discovery даёт 769/769. Private `research/lab/wave5-20261209/G-tests-draft/generator-wave5.draft.mjs` сохранён как evidence, но не импортируется production test runner, потому что отсутствует private `scripts/design-seed-repair.mjs`. Targeted tests по workflow, robustness, resources, sockets и seed repair дают 44/44. `node poe-db/scripts/agent.mjs doctor --deep` сообщает `ready: true`. H1 не сертифицирован и H2/H4 не начинались.
