# S6, первый срез: проверка устойчивости готового XML

Статус: модуль и целевой тест готовы, в `agent.mjs` пока не подключены (файлом владеет основная сессия). S6 этим не закрыт.

## Что работает

`scripts/design-robustness.mjs` экспортирует `robustnessReport({xml, request, out, budgetCalcs, mapMods, bossTiers, unbuffed, progression, stopFile, wallTimeMs, concurrency})`, `robustnessCommand(args)`, `robustnessHelp` и вспомогательные чистые функции (`planScenarios`, `scenarioMetrics`, `judgeScenario`, `requestCriteria`).

Новой математики нет, всё считается существующими модулями:

1. **Базовая линия.** XML заново открывается в закреплённом PoB (`runPob`, scenario `sustained`), затем replay экспорта (`calculatedState` + `verifyStateExport`). В отчёте раздельно: `replay_match` (пересчёт совпал) и `valid` (совпал и прошёл контракт состояния: очки, требования, сокеты). Плюс `engine_warnings`, `unparsed_item_modifiers`, `unparsed_custom_mods`, `applied_supports`, `allocated_points`, `skill_disabled_reason`, механические правила (`validatePrototype`). Метрики через `summarise` с чистыми map boss и rare, как в design-generate.
2. **Сценарии** (`analyzeEncounter`): боссы `map_boss` (T из request), `pinnacle`, `uber`; `rare`; `map_boss` в PoB-сценарии `unbuffed` (без charges/Onslaught/Killed Recently); ограниченный набор опасных модов карт по умолчанию: deadliness, exposure, elemental-weakness, vulnerability, smothering, stasis, profane, resistant. Каждый мод сравнивается с чистым врагом того же тира; моды только для босса — с map boss. Для модов дополнительно `verdict/reasons/vs_clean` из `sweepVerdict`.
3. **Метрики по сценарию.** Значения, зависящие от врага и модов (DPS, EHP, max hit, hits to die, Life/ES, резисты), берутся из строки сценария. Mana sustain строка не сообщает: он переносится из базовой линии только для сценариев без изменения игрока; иначе `null` и `mana_sustain_basis: unknown_player_changed_by_scenario`.
4. **Критерии запроса.** Используется `B.hardFilters` на каждый сценарий. Для каждого критерия (`buttons_limit`, `minimum_*`, `mandatory_mana_sustained`, `mandatory_resistance_*`) — `pass/fail/unknown`. `minimum_rare_dps` в сценарии с боссом (и `minimum_boss_dps` с rare) — `not_applicable`. Прочие отказы hardFilters (`no_damage`, `requirements_unmet`, `unparsed_item_mods`...) — `hard_failures`. В сводке худший статус по сценариям. Критерий, не покрытый ни одним рассчитанным сценарием, — `not_checked`, общий итог тогда не может быть `pass`. Невалидный экспорт даёт итог `fail`.
5. **Прогрессия.** `analyzeProgression` в режиме plan (без расчётов) находит стадии, сохранённые в XML. Одна стадия — `omitted: single_stage`; несколько стадий и достаточный лимит — полный прогон, флаги стадий и регрессии. Критерии запроса к стадиям не применяются (они для конечной стадии).
6. **Лимит.** Используется `calculationControl` + `withCalculationControl`: каждый `runPob`/`runBatch` резервирует расчёты, включая попадания в кэш. Сценарий запускается, только если вся его стоимость помещается (1 для чистого врага, 2 для мода, план стадий для прогрессии). Иначе — `omitted: calculation_limit`, более дешёвые сценарии ещё выполняются. `stop_requested`/`wall_time_limit` прекращают оставшиеся. Отчёт `partial` при лимите, остановке или ошибке сценария.
7. **Пропуски и неизвестное.** `omitted` с причинами (`unknown_map_mod`, `map_mod_not_in_band_*`, `unknown_boss_tier`, `calculation_limit`, `single_stage`, `disabled`, причина остановки). Для каждого сценария: `engine_warnings`, `unparsed_custom_mods`, `not_modelled`, не-ok `build_checks`, `assumptions`. Отдельный список `not_checked`: отсутствие on-kill кроме сценарных переключателей, uptime фласок, burst против sustained, порядок покупок, thorns/ground/on-death.

## Выполненные проверки

Из `poe-db`:

- `node --check scripts/design-robustness.mjs`, `node --check test/design-robustness.test.mjs` — без ошибок.
- `node --test test/design-robustness.test.mjs` — **2/2 pass**, около 1.3 с на прогретом кэше (первый прогон около 4.4 с).
  - Реальный PoB на `fixtures/fireball-control.xml`, лимит 6: map boss, rare, exposure; `minimum_boss_dps` pass; `not_applicable` для rare; резисты fail; в exposure mana sustain `unknown` (не pass); неизвестный мод и одна стадия попадают в `omitted`. Replay совпал, но `valid:false` из-за `requirements` (у фикстуры без экипировки не выполнены требования), итог `fail` — честный отрицательный случай.
  - Лимит 3: после базовой линии и map boss — `partial`, `calculation_limit`; uber, rare, exposure пропущены; `minimum_rare_dps` `not_checked`, итог не `pass`.
- Вывод теста: `research/lab/designs/s6-robustness-test/report.json`.

Не выполнялись: полный `node --test`, generate/job/benchmark, CLI через `agent.mjs` (не подключён). Во время работы общий operation lock держал другой живой процесс. Тест вызывает модули напрямую, как остальные целевые тесты, и блокировку не берёт и не трогает.

## Ограничения

- Сценарий = одно столкновение или один мод отдельно; комбинации модов неаддитивны и не считаются.
- Mana sustain в сценариях с модами и `unbuffed` неизвестен: `analyzeEncounter` не возвращает полный output. Требуется расширить строку encounter (не трогал чужой файл).
- Набор модов по умолчанию — разумный набор, а не выведенный из контента запроса. Мод `exposure` у билда с резистами ниже нового максимума честно даёт 0% изменения.
- Прогрессия проверяется только по стадиям, уже сохранённым в XML; порядок покупок и промежуточные варианты из S3/S5 не строятся.
- `boss_dps` сверяется на каждом тире босса. Если запрос подразумевал только map boss, сводка покажет fail на uber — это видно по `failed_in`.
- Кнопки и clear_score берутся из базовой линии. Если основной камень не найден в базе, `clear_score = null`, `main_gem_known:false`.
- Приостановка внутри одного `runBatch` не мгновенна (как и в calculation-control).

## Предлагаемое подключение в agent.mjs

1. Импорт: `import { robustnessCommand, robustnessHelp } from './design-robustness.mjs';`
2. В диспетчере группы `design` добавить операцию `robustness`: `case 'robustness': return robustnessCommand(rest);` (`rest` — аргументы после `design robustness`). Для `--help` вернуть `robustnessHelp`, как у других операций design.
3. Добавить `design robustness` в список конфликтующих операций, которые выполняются через `withOperation` (она запускает PoB и пишет `--out`), как `design generate`.
4. В строке help группы `design`: `robustness — bounded scenario/progression check of a finished XML (partial on limit)`.

Пример: `node poe-db/scripts/agent.mjs design robustness --xml <final.xml> --request <request.json> --budget-calcs 30 --out research/lab/designs/s6-robustness-<name>`.

Стоимость по умолчанию: 2 (база + replay) + 3 босса + rare + unbuffed + 8 модов × 2 = 22 расчёта, плюс стадии прогрессии, если их больше одной. Лимит по умолчанию 40.

## Следующий шаг

Вернуть полный output (или mana-метрики) из `analyzeEncounter`, чтобы mana sustain в сценариях с модами стал известен. Подключить отчёт к выбранному XML в generate/job как финальный этап. Добавить сценарии «без фласок» и «burst против sustained» через конфигурацию сценария PoB.
