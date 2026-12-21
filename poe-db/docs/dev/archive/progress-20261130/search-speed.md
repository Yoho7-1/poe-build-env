# Скорость поиска: холодный путь пула ходов (сессия search-speed)

Статус: **фаза 2 завершена, не закоммичено.** Патч `research/lab/profile/patches/cold-path.patch` применён к `poe-db/scripts/analysis-candidates.mjs` и `poe-db/experiments/craft-lab/v2/export.mjs` (последний передан этой сессии мастером). Холодный пул ходов: 35.9 с → 0.85 с. Локальный поиск на 40 расчётах: 40.4 с → 6.5 с. Вывод идентичен.

## Итог фазы 2: локальный поиск, `design generate --budget-calcs 40`

Запрос `research/lab/designs/s11-rare/priced/request.json` (local_base_xml + local_prices). Скрипт `research/lab/profile/search40.sh` делает три прогона подряд: «до» (исходники HEAD через `patch-loader.mjs`), «после» (рабочие файлы), ещё раз «до». Третий прогон получает тот же тёплый кэш PoB, что и «после».

| Прогон | Wall, с | CPU-профиль, с | priceQuery | appraise (renderRoll) | PoB: runPob + encounter batch |
|---|---:|---:|---:|---:|---:|
| до (1-й) | 40.4 | 40.3 | 17.4 | 10.9 | ≈9 (5.5 + 4.3) |
| до (повтор, тёплый кэш) | 34.7 | 34.6 | 17.4 | 10.7 | ≈4 |
| **после** | **6.5** | **6.4** | 0 | 0.35 | ≈4 (2.45 + 1.9) |

Раскладка «после» (inclusive): `beamSearch` 5.1 с, `finalizeKits` 2.9 с, `proposeBuildMoves` 0.9 с за все состояния. PoB занимает около 4 с: старт persistent-хоста (`pob-pool.mjs startHost`, ожидание в `sleep`) 1.9 с и `runBatch` → `spawnSync` в `analyzeEncounter` из `finalizeKits` 1.9 с. Остальное — меньше 0.3 с на функцию (decodeBuild 0.23, loadCatalog 0.24, calculatedState < 0.2).

**Неизменность поиска.** `compare-runs.mjs` сравнивает выходы после нормализации имени каталога прогона, UUID, отметок времени и полей времени/кэша. `automatic-search.json`, `report.json` и `packages/report.json` совпадают во всех трёх прогонах. Общий sha256 шести XML кандидатов (`packages/candidate-*.xml`) одинаков до и после.

**Неизменность пула на реальных файлах (без загрузчика):** digest `cold-pool.mjs --mode pool` после применения равен digest до (`6b1fdc60…`), дамп совпадает побайтно.

**Тесты:** `node --test test/design-search.test.mjs test/candidates.test.mjs experiments/craft-lab/v2/test/v2.test.mjs test/item-appraise.test.mjs` — 43/43 pass. `node --check` обоих файлов — ok.

**Следующие узкие места (не мои файлы, решение мастера):**
- Старт persistent-хоста PoB — 1.9 с на процесс (`pob-pool.mjs`). Помог бы прогрев параллельно с первым построением пула или пакетной финализации. Это не правка результата.
- Encounter-батчи `finalizeKits` идут через `runBatch` → `spawnSync`, то есть отдельные процессы, а не persistent-хост: 1.9 с.
- Абсолютное время PoB «холодного» поиска не измерено. Кэш `cache/calculations` уже содержал большую часть расчётов этого запроса из прогонов s11, флага отключения кэша в `runPob` нет. В первом прогоне PoB занял около 9 с, в повторе около 4 с.

## Фаза 1 (исходный анализ)

## Где время (холодный `proposeBuildMoves`, без PoB)

Вход: один базовый XML из `research/lab/designs/s7-smoke/prototypes/`, вызов как в `automaticLocalSearch` (rares + main-skill, limit 16), бюджет `run` — заглушка (одинаковая до/после). Профиль `node --cpu-prof`, сводка — `research/lab/profile/cpuprofile-summary.mjs`.

| Доля холодного вызова | Причина |
|---|---|
| 59 % (≈18.7 с) — `priceQuery` (`reference-store.mjs`) | `priceRows` → `priceQuery` на каждое имя камня/уникального предмета. Условие `p.name=? COLLATE NOCASE` не может использовать индекс `prices_name` (BINARY): `EXPLAIN QUERY PLAN` = `SCAN p`, 86 651 строка, плюс COUNT и коррелированный подзапрос последнего снимка. ≈42 мс на имя; supports ≈100 имён, uniques 120–215 на слот. |
| 35 % (≈11 с) — `renderRoll` (`craft-lab/v2/export.mjs`) | Rare-варианты → `appraiseItem` → построение индексов каталога (`indexMods` → `lineTemplates` → 2× `renderRoll` на мод). `renderRoll` на каждый мод фильтрует все 10 960 строк `catalog.translations`. Индексы кэшируются на процесс (WeakMap), поэтому дорог только первый вызов; Helmet один 9.1 с — нужен индекс аффиксов всего домена. |
| < 3 % | Всё остальное: `loadCatalog` (sha256 + JSON ~57 МБ) 0.3 с, `knowledge()` 0.08 с, `readBuild` ×8 на вызов 0.02 с, `loadTree`, `pobGems`, `pobUniques`, `uniquesCatalog` — по 10–35 мс. Кэш на диске для них не нужен. |

## Правки (патч `research/lab/profile/patches/cold-path.patch`, `git apply --check` — чисто)

1. **`poe-db/scripts/analysis-candidates.mjs` (мой файл), `priceRows`:** один запрос по последним снимкам платформы → индекс «имя → первые 100 `variant_json` в порядке `priceQuery`», свёртка регистра как SQLite NOCASE (только ASCII). `choosePriceRow` читает только `variant`, поэтому строки — `{variant}`. Кэш — по mtime `workbench-3.30.sqlite`, как в пакете 19: обновлённый снимок читается заново. `priceRowCache` удалён (индекс ≈66 мс на процесс, разбор JSON — по требованию).
2. **`poe-db/experiments/craft-lab/v2/export.mjs` (не мой файл — решение мастера), `renderRoll`:** индекс «stat id → строки переводов» на объект каталога (WeakMap, ≈4 мс). Кандидаты — объединение строк по статам мода в исходном порядке каталога, затем тот же фильтр и та же стабильная сортировка. Инвалидация не нужна: каталог закреплён sha256 в `sources.json` и загружается один раз на процесс; индекс живёт, пока жив объект каталога.

Альтернатива для п. 1 на уровне `reference-store.mjs`: индекс `prices(name COLLATE NOCASE)` — требует записи в `data/*.sqlite` и выпуска данных; ускорит и `price get` в CLI. Пока не нужна: правка в генераторе закрывает горячий путь.

## До / после (одинаковый вход, свежий процесс, без PoB)

| Этап | До, мс | После, мс |
|---|---:|---:|
| generateSupportCandidates (цены, холодно) | 4294 | 67 |
| generateUniqueCandidates Amulet / Belt / Helmet / Body Armour | 3425 / 2647 / 4585 / 4031 | 10 / 7 / 10 / 5 |
| rareVariants Weapon 1 / Helmet / Body Armour | 2414 / 9137 / 155 | 44 / 166 / 25 |
| craft-lab loadCatalog | 340 | 295 |
| **Весь процесс по этапам** | **31 566** | **1 183** |
| `proposeBuildMoves` раунд 0, холодно (режим pool) | 35 870 | 878 |
| раунд 1 / раунд 2 (новые rare-смещения) | 881 / 641 | 191 / 145 |
| раунд 0 повторно (тёплый, пакеты 18–19) | 131 | 91 |

## Доказательство неизменности

- **Пул:** `cold-pool.mjs --mode pool` — канонический дамп `proposeBuildMoves` (раунды 0–2, 16 ходов в каждом, с rare coverage) и полных пулов supports (106), supports limit 8, uniques для 8 слотов (0–215), anoints. До и после — один sha256 (`6b1fdc60…`), дампы совпадают побайтно.
- **Цены отдельно:** `equivalence-check.mjs --prices` — 1 733 имени (все support display names и уникальные предметы каталога, а также проверки регистра и Unicode), 1 377 с ценами: 0 расхождений с `priceQuery(...).results[*].variant`.
- **Переводы отдельно:** `equivalence-check.mjs --translations` — все 40 831 модов каталога: 0 расхождений (те же объекты строк в том же порядке), 8.85 с → 0.05 с.
- **Тесты** с пропатченными модулями (`--import research/lab/profile/patch-loader.mjs`): candidates 10/10, design-search 6/6, craft-lab v2 20/20, item-appraise 7/7.

## План фазы 2 (выполнен 25.11.2026)

1. `git apply research/lab/profile/patches/cold-path.patch` (часть для `export.mjs` — только с согласия мастера; без неё холодный путь ≈12 с вместо ≈1 с).
2. `node --check`, целевые тесты: `node --test test/candidates.test.mjs test/design-search.test.mjs experiments/craft-lab/v2/test/v2.test.mjs test/item-appraise.test.mjs`.
3. Повторить `cold-pool.mjs --mode pool` на исходниках (без загрузчика) и сравнить digest с `out/pool-before.json`.
4. Профиль локального поиска на 40 расчётах (берёт operation lock, PoB): команда — в `research/lab/profile/README.md`. До/после по самому поиску: первый прогон даёт реальное время PoB; для сравнения не-PoB части повтор берёт PoB из `cache/calculations`, кэш одинаков в обоих прогонах.

## Не проверено

- Холодное время PoB для поиска без кэша `cache/calculations` не измерено (см. выше).
- Замер — один базовый XML (3 rare-слота). Время rare зависит от доменов и классов предметов: первый Helmet строит индекс аффиксов домена; на других билдах время распределится иначе, но обе правки убирают общую причину.
- Фаза 1 проверялась через подмену исходника при загрузке. В фазе 2 патч применён к файлам на диске, пул и тесты проверены заново уже без загрузчика.
- Правку `export.mjs` мастер разрешил: сессия S3 с этим файлом закончила. Чужие незакоммиченные правки в `craft-lab/v2` (crafts, rules, coverage) не затронуты.
- Прогоны шли параллельно с S7, поэтому абсолютные «до» могут быть завышены. Соотношение цифр это не меняет: порядок совпадает с пакетом 19 (≈28 с).
