# Прогресс SYSTEM-ROADMAP

## 09.12.2026 — курс Currency: биржа poe.ninja вместо stash currency/overview

Цены обновлены по просьбе пользователя. Устаревший эндпоинт `stash/current/currency/overview` дал Divine `chaosEquivalent` 130.8: это среднее из редких выборок pay/receive (14–20 объявлений). poe.ninja показывает 251 (скриншот пользователя), а `divineValue` предметных фидов даёт 250.8. Currency теперь берётся из `exchange/current/overview` (`normalizeExchange` в `fetch-economy.mjs`, `overviewUrl` в `price-refresh.mjs`): цена = `primaryValue` при `core.primary = chaos`, имена — из `items`. Divine 250.8, в категории 108 позиций вместо 38. Добавлен тест в `enrichment.test.mjs`. Снимок Currency 13:20 со значением 130.8 сохранён в истории как ошибочный источник.

## 09.12.2026 — план: цена rare через стоимость крафта

Код не менялся. В SYSTEM-ROADMAP добавлен п. 2: craft-backed estimate для rare (база + p90 расхода маршрута + bench, режимы craft/buy с коэффициентом `k`, калибровка `k` по quotes, отдельный вердикт `estimated_within_budget`, confirmed/certified не затрагиваются). Прежние п. 2–5 сдвинуты на 3–6. Добавлен п. 7 «Обучение»: аудит кода показал, что модель почти не влияет на генератор (только `orderByModel`, 0 из 11 кандидатов принято, цель — потеря при удалении, а не прирост при добавлении); план 7a–7f: замер против «без модели», честная приёмка, цель из траекторий поиска, доведение до решений, скорость, данные.

## 30.11.2026 — легальность предметов, шаг 1

da980b5, tests 527/527. PoB-роллы `{range:r}(a-b)` разрешаются по pinned applyRange; неизвестный ilvl не блокирует при модах ≤ ilvl 86. Rare в выдаче табло: structural pass 36 → 45, unknown 49 → 40, fail 0. Frozen acceptance из корня (fingerprint 58c4f21b): 10/10 valid, 9 fit, 0 certified — как в прогнозе; `items` unknown остаётся на всех задачах.

## 30.11.2026 — self-degen, metered budgets, пути refinement, market references

[Отчёт](progress/metered-budget-acceptance.md). Коммиты fc8e878, a8b78e3, 2d1109d, 29a7753; tests 525/525. Frozen acceptance из корня проекта: 10/10 replay-valid, 9 request-fit, 0 certified; artifact QA 10/10. Промежуточные прогоны c363a60 (Skeletons no_prototype из-за недосчёта бюджета) и a8b78e3 (запуск из poe-db, refinement ENOENT — несопоставим) сохранены как негативные. Saboteur budget unknown — нехватка quotes на 10 author rares, не дефект. Блокер certification на всех задачах — `items` unknown и неподтверждённый бюджет; новый план — [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md).

## 27.11.2026 — сохранение архитектуры и paid-event boundaries

[Отчёт](progress/architecture-boundary-retention.md). Код4f5f10d, tests516/516. 7/10 replay-valid, 5 request-fit, 0 certified, 1890logical evaluations +42artifact checks, те же160+24+30. Сохранены прежние пять fits; цель+2fit не достигнута. Native Champion даёт conditional Bladefall; ED/HFT upkeep и Saboteur300Chaos не доказаны. Inactive variant diagnostics исправлены через PoB; active unparsed не скрыты. Model/main frozen, UIautomationfalse.


## 26.11.2026 — S1h: измеритель восстановлен, политика experimental

[Результат и ограничения](progress/s1h-scoreboard.md). Код e9f5a43, tests502/502. Доказано маскирование selected ED/minion damage сторонним FullDPS, включая точное946762 S1g; selected scope исправлен, quota reserve снят, недоказанный mandatory marginal gate shadow. Один frozen scoreboard6/10 valid,0 certified,1782 evaluations: Cyclone44.154M boss/+101.5Mana восстановлен, Fireball регрессирует относительно S1f567027->394064; compare regression/keep_baseline. Три новых exact workflow artifacts проверены18 дополнительными calls; Cyclone5positive, Ground Slam2negative damage marginals, Skeletons2слишком малых вклада. Это не выполнение пяти strong Supports повсеместно. Generation evidence не автоматически final после workflow refinement. Пакет experimental; следующие действия — Fireball loss и bounded joint Supports/final workflow evidence, без повторного scoreboard до удачи. UI endpoint в конце недоступен; до работ automation=false, active/main не менялись.

## 26.11.2026 — реальные matched replays и support diagnosis (H-021)

[Отчёт](progress/matched-replay-results.md): три выбранных семейства, exact normalized XML/fresh replay, marginal Support probes, две eligible conditional/unpriced пары. Cyclone recovery repair: Mana/s -98.2->+105.3 при тех же points/supports/defence, DPS -810090. ED damage support restoration: 447214->1581974 DPS, пять вкладов 24–31%, continuous Mana/s -144.7/upkeep unknown. Fireball requirements и item-granted support scope не закрыты; Guardian cross-family control отклонён. Нет corpus percentile/equal-budget/gameplay certification. CLI build card replay сохраняет evidence/XML и RU guide. Active Overrides включены в acquisition manifest с application и unknown price/availability. 16 transformation engine controls выполнены, effective-node mastery coverage остаётся открытой. Полный тестовый прогон и метеринг — в отчёте; scoreboard не нужен для diagnostics-only/search-unchanged пакета.

Действующий план — [SYSTEM-ROADMAP.md](SYSTEM-ROADMAP.md) (с 30.11.2026); точка старта — [NEXT-SESSION.md](NEXT-SESSION.md). Таблица S0–S8 и пакеты 1–35 ниже — история прежнего плана ([archive/SYSTEM-ROADMAP-20261126.md](archive/SYSTEM-ROADMAP-20261126.md)); новые записи — в конце файла. Полный журнал пакетов 1–19 — [archive/SYSTEM-PROGRESS-journal-20261125.md](archive/SYSTEM-PROGRESS-journal-20261125.md); отчёты сессий — [progress/](progress/).

Субъективные проценты готовности не используются. Числа PoB — условный расчёт, не игровой тест; цены в демонстрациях — SYNTHETIC.

## Этапы прежнего плана (история)

| Этап | Статус | Что есть / чего нет |
|---|---|---|
| S0 | Частично | Эталонный прогон 8/8 с совпавшим fingerprint. Нет полной матрицы (DoT, Trigger, бюджеты, кнопки) и повторного воспроизведения; большой benchmark автоматически не повторять. |
| S1 | Частично | Durable design jobs: ID, этапы, лимиты, checkpoint, лучший проверенный результат, общая блокировка CLI/UI, stop/deadline, no-progress. Нет resume внутри шага поиска. |
| S2 | По фактам | Общий delivery gate требует всех 11 checks без fail/unknown для certified и подтверждённой цены/availability. Физические Links/colors/Gem groups проверяются отдельно от предупреждений PoB; structural rare failure блокирует выдачу. Вложенные Clusters и непроверенные альтернативные weapon scenarios остаются unknown. |
| S3 | Частично | Identity/evidence v2 (Item XML ModRange/selectors, Gems, copies), полный активный/required/omitted комплект, единый market/budget context, quotes и recovery actions. Reference/draft не подтверждают delivered price; v1 требует новых наблюдений. Bench completion симулируется, fracture/freshness/coverage явные. Independent listings, special acquisition и полная legacy effective-эквивалентность не доказаны. |
| S4 | Частично | Пакет 26: атомарные point transfers/Mastery/outer Cluster, resource pairs/triples, family quotas, XML topology diversity, canonical transition dedup, bounded stress fallback и local budget без cap12; см. audit-search-synergies-20261126. Занятые/вложенные Clusters и Bloodline exchange omitted; точное равенство point spend требует PoB.  Локальный поиск по 1 или 2–4 base XML с равной долей расчётов и общим Pareto; распределение квоты по категориям с учётом цены; смена main skill внутри базы (opt-in). Адаптивное распределение (opt-in `local_scope_allocation: adaptive`, резерв 0.4 на второй круг от лидирующего комплекта) реализовано; парная проверка на двух базах S14 при лимите 80 (SYNTHETIC цены, `research/lab/designs/s4-adaptive-20261125`) дала тот же выбор и метрики, что equal (66 против 70 расчётов) — улучшение не показано, по умолчанию остаётся equal. |
| S5 | Частично | Упрощения (одна или несколько групп, уровень гема, аффиксы rare), отчёт `tradeoffs` (Chaos за единицу DPS/EHP/max hit). |
| S6 | Встроен | `design robustness`: обязательные сценарии (map boss и rare тира запроса) и stress (pinnacle, uber, unbuffed, burst, без фласок, моды карт с учётом восстановления); mana по сценарию; этап `request.robustness` в локальном и обычном generate/job. Частичный uptime фласок: opt-in `flask_report` в PoB worker (uptime из tooltip PoB — нижняя граница по пассивной генерации зарядов; Mageblood constant; иначе unknown) и stress-сценарий `partial_flasks` (сессия s6-flask-uptime). |
| S7 | Контракт | `compare run|verify|summary`: равный бюджет, уровни program_test/validation/independent, защита от утечки, протокол по hash; история активаций и `learning rollback --to`. Первое реальное сравнение 25.11.2026 (`research/lab/benchmarks/s7-equal-budget-20261125`, protocol valid): joint search on против off, лимит 400 — verdict `improved` (independent 2 improved / 2 unchanged, validation 2/2, регрессий нет). Прирост только boss DPS (Lightning Arrow +3.4%, Summon Skeletons +10.1%; validation SRS +37.2%, Barrage +50%), EHP и max hit без изменений; кандидат тратит на ~27 расчётов больше в пределах того же лимита (никто не упёрся в 400). По итогу joint search включён по умолчанию в design generate (`--no-joint-search` выключает); оценка моделей в learning оставлена на стабильном генераторе (joint_search:false) для сопоставимости с прежними evaluation. Прирост обучения модели не доказан. |
| S8 | Частично | Навыки `.agents/skills` описывают новые команды. Нет проверенного сквозного прогона ассистента от запроса до гайда. |

## Пакеты этой серии (кратко)

1–10. Эталон S0; durable jobs, lease и общий лимит расчётов; общий контракт состояния и replay экспорта для search/optimize/generate; локальная ведомость полного комплекта; локальные планы и автопоиск по одному base XML; первые упрощения.
11. Операции получения rare, соседи rare, quote-requests, распределение квоты по категориям с учётом цены, `item acquire`.
11b, 12, 12b. Сведение параллельных сессий S6/S7/S8 и max hit; политика обязательных и stress сценариев; этап robustness в локальном generate; weakest max hit проверен — метрика верна, опасность мода судить по vs_clean.
13. Восстановление в вердикте модов, mana по сценарию, robustness в обычном generate; craftsim-оценки (сессия S3) и `craft_estimates` в quote-requests.
14. Несколько base XML с равной долей; tradeoffs; bench и пакеты rare в поиске; отсев состояний с неразобранными модами комплекта (правило как в hard filter).
15. Stress-сценарии burst и без фласок; смена main skill внутри базы; обновлён навык дизайна.
16. Проверки S2 по фактам; строгая сертификация.
17. Сравнение маршрутов крафта: chaos spam, essence, fossil.
18–19. Кэш пула unique и запросов цен: повторное построение пула ходов около 28 с → 0.1 с.
20. Сравнение S7 и joint search по умолчанию; S4 adaptive (opt-in, не доказан); маршруты крафта S3: Harvest reforge/augment/swap (assume), пары fossil, bench-финиш с multimod (сессия s3-craft-routes). Сравнение S7 равного лимита (joint search on/off, 8 задач): improved без регрессий, только по boss DPS; `corpus discover --tags` и повторы сетевых ошибок (сессия training-sources).
21. Холодный путь пула ходов: поиск цен и renderRoll — первый пул 35.9 → 0.85 с, локальный поиск на 40 расчётах 40.4 → 6.5 с при идентичном выводе (сессия search-speed); S6 partial_flasks.
22. quote-requests: market_reference из снимка poe.ninja (unique, gem, cluster) и quote-draft.json (availability market_snapshot, ledger оставляет unknown до подтверждения пользователем).
23. S8-находки: остановка по лимиту больше не теряет оценённые прототипы (частичный отчёт с метриками и фронтом, задачи и novelty не стартуют без запаса лимита); corpus seed падал на config.customMods (теперь пустое значение очищает блоки custom mods).

26.11, наблюдение (пакет реализации ещё не завершён). Подтверждены живые абляции фонового pipeline и прежний active `b5b35fd34d122cc399252856`; рост корпуса не означает рост качества. `evaluate` не активирует модель, требуется отдельный guard accept. S8 run2 уже упал (stage1 exit 3221225794 → ENOENT report), прежняя запись об ожидании lock исправлена. Источники/данные не менялись из-за freeze. Факты и оставшийся пакет — `progress/model-training.md`, `progress/s8-e2e.md`.

24. Обучение закончено (26.11, 02:29 МСК). Устранена настоящая утечка split: 25/41 held-out карточек, включая 6/10 validation; XML и старый manifest сохранены без замены. Reservations защищены в общем импорте и train/snapshot, полный overlap/hash preflight выполняется до truths. Один исправленный evaluation кандидата `f462671f6d260767dc78dc43` (657 builds / 49 678 components): **rejected** — accuracy 0.689655 → 0.675862, macro-F1 0.528442 → 0.521832, регрессии items/supports/skills и Elementalist/Deadeye; reused validation 10 builds / 145 components. Active остался `b5b35fd34d122cc399252856`; quality control pass, checksums/fingerprint совпали. 2 целевых теста pass. Freeze снят, automation возвращён enabled, pending/active 0. Локальные pipeline/watch исправлены для честного terminal status; S8/чужие staging не интегрировались. Полный отчёт — `progress/model-training.md`, evidence — `research/lab/mt/repair-20261126/`.

## Найденные и исправленные ошибки (для контроля)

- generate при calculation_limit выбрасывал все оценённые прототипы; novelty тратил расчёты вне бюджета задач и обрывал прогон (пакет 23).
- Все corpus-seed прототипы падали: config.customMods не опция PoB 2.68 после перехода на customModsList (с пакета 1–11, пакет 23).

- Распределение поиска при малом лимите всегда выбирало downgrade и повторяло ход (пакет 11).
- Отсев неразобранных модов считал зачарование автоматических фласок (пакет 14, исправлено в том же пакете).
- Поиск типов гема для смены main skill — неверный ключ; пустые подписи групп ломали add_groups (пакет 15).
- Базовые hits_to_die копировались во все сценарии robustness (пакет 12b).

## Как вести журнал

После каждого крупного пакета добавлять сюда строку в «Пакеты» и обновлять таблицу; подробности (числа, артефакты, проверки) писать в журнал пакета в archive или в отчёт progress/. Старые результаты не выдавать за актуальные.

25. Feasibility/budget: live-интеграция F1–F9, identity/evidence v2, физические sockets и structural fail/unknown, единый gate direct/local/generate/job, copies/swaps и craft recovery. 43 уникальные целевые проверки прошли в отдельных прогонах; финальные новые unit/PoB tests 11/11, syntax 23/23. Два коротких PoB fixtures подтверждают ModRange и positive/negative delivery parity; цены SYNTHETIC. Детали, ограничения и shared contracts/SHA — `progress/audit-feasibility-budget-20261126.md`. Search-пакет26 уже сведён поверх этого пакета; staging superseded.

26. Search integration поверх a3773f7: F1 skills merger, F2 pre-evaluate dedup, F3 bounded stress alternatives; point transfers/refill, resource quotas и physical-socket preservation. 34 уникальные целевые проверки (27 + 6 local + 1 search-delivery), smoke automatic local и joint search с exact replay. Без benchmark/обучения; SYNTHETIC цены.

27. S8 workflow CLI и отдельный conditional prototype: exact XML/state handoff, bounded refinement, durable stage failures, quote requests и RU guide. Local smoke даёт полезный XML при unconfirmed ценах; selected null/certified false, robustness partial/unknown сохранены. Syntax + 8 целевых tests pass. Полный S8 ещё не закрыт: реальный scratch handoff и реальный evidence import не доказаны. См. progress/s8-e2e.md.

28. Планирование после полного аудита (26.11.2026): сохранён план дальнейших исправлений и развития; ближайший приоритет пользователя изменён на K0-K4 (знания, теги/моды, Bench/Harvest, acquisition, стоимость и риск крафта). Подробности и критерии в SYSTEM-ROADMAP, точка старта обновлена в NEXT-SESSION. Только документация: новые данные/механики/источники не импортированы, tests/benchmark не запускались.

29. Knowledge/crafting: общий offline CLI, K0 inventory, typed indices и mod pool parity, effect-to-source links, Bench/Harvest catalog/resource costs и scenario probes, bounded fixed-route samples + dated resource estimates. 7/7 targeted tests и neutral Harvest CLI smoke pass; money unknown, game_validated false. Новых внешних фактов не импортировано. K0/K1 основа реализована, K2/K4 частично; см. progress/s3-craft-routes.md и LOCAL-PRICES. Automation после работы восстановлена по исходному снимку.

Пакет30 (26.11.2026): knowledge coverage по9 Bench handler families и42 Harvest entries; item-goal one-step planning через существующий engine, intermediate retained/reached и resource budget stops. Исправлен zero start_cost pricing crash. Evidence и ограничения — progress/s3-craft-routes.md. Автоматический acquisition/search ещё не подключён, K0-K4/S8 остаются частичными.


## Package31 — 2026-11-26: model/evidence audit

See progress/contextual-learning.md. New snapshots apply provenance/completeness/baseline eligibility; excluded raw reports preserved. Versioned contextual removal predictor, compatible dispatch, family-split offline study, canonical Unique/Anoint descriptors and main skill group field fixes implemented. Saved-data challengers did not beat legacy on classification/top-3; no activation, active b5b35fd34d122cc399252856 retained. Next: task-specific replacement/addition trajectory labels and mastery effect recovery; do not tune on consumed contextual31 final split or repeat mass ablations.

## Package32 — delivery reliability foundation (2026-11-26)

Implemented: workflow owns the shared operation lock for direct and CLI callers; competing operations are rejected before output/calculation. Stage exceptions preserve a durable stage report reference, calculation usage and recoverable prototype rows. Workflow suppresses stage robustness and performs final robustness once; stage and robustness calculation accounts are separate. Robustness limits validated before generation. Taxonomy cache now includes gap registry content.

Delivery gate examines nested mechanical checks: pass/not_applicable are judged, fail prevents admissibility, warn/unknown/unrecognised or absent evidence prevents certification. Conditional prototypes remain possible; this does not establish exhaustive mechanic coverage. Local finalization accepts priced kits with null budget, while monetary-budget requests retain within_budget requirement. Unknown prices never become free.

Validation: syntax checks on changed executable modules; 14 distinct targeted controls across design-workflow and feasibility-budget, including operation contention, durable report recovery, unknown mechanics and priced null-budget gate. No real PoB smoke, full suite, benchmark or training. No certification/game validation claim. Active model unchanged.

Remaining A: comprehensive stop/deadline recovery and XML-bound robustness provenance, direct/local/generate integration controls for priced null-budget selection, richer coverage dimensions and total-budget reconciliation. B and C remain pending: request-aware exploration, multiple architecture refinement, knowledge route integration, task-specific trajectories, scratch handoff smoke and factual RU guide. Continue the large roadmap package from these remaining items; do not restart K0 or repeat passed controls without changes.

План обновлён после пакета32 и сравнения изображений (26.11.2026): актуальные P1-P7 в SYSTEM-ROADMAP; P1 remaining reliability -> P2 request-aware search/trajectories -> P3 whole tree/item/Jewel architecture -> P4 attainable crafting/mechanics -> P5 task-specific learning -> P6 delivery/progression; P7 independent protocol задаётся заранее. Реализация этих этапов не объявлена. Статусы пакетов30-32 учтены, актуальная точка старта обновлена. Только документация, без расчётов/обучения/изменения automation.

## Package33 — request exploration and exact robustness binding (2026-11-26)

Implemented: robustness reports bind input XML SHA256, baseline engine/contract/scenario/config; workflow certification requires the same identity as exported state. Stage robustness is not reused. Workflow retains the better eligible exact-state handoff across refinement and reports total calculation usage (null if any phase is unknown), plus separate coverage dimensions.

Local beam now accepts request scoring: bounded priority reward, minimum deficit and mandatory mana penalties, while existing Pareto/diversity/temporary-loss and final encounter gates remain. Cost unknown is not zero. Mandatory capped elemental resistances also steer exploration using known current caps; life minimum uses calculated Life. Unavailable encounter metrics are not inferred as satisfied. Scratch screening and multi-scope scheduling are not yet unified with this policy.

Durable automatic-search trajectories record parent XML identity and changes/context before PoB; completion adds multiple metric deltas, engine/contract/config/resources/checks/warnings/supports; errors/stops retain a record. Mastery effect IDs remain in exact changes. Training eligibility false; active model unchanged. No upgrade labels inferred from removal truth.

P3 start: bounded (12 attempts) route + Jewel/Cluster + item triples reuse existing merge and normalise/PoB gates, with explicit quota omissions. Only existing ordinary/unoccupied proposal pools; occupied/nested Clusters and Bloodline remain omitted. No measured benefit or equal-resource comparison established.

Validation: design-workflow (6 controls) and search-context (4 controls) pass; changed modules syntax checked. Real bounded robustness smoke: research/lab/designs/package33-robustness/report.json, 3/3 calculations, replay valid, partial/unknown because mandatory rare omitted. Engine warnings empty, custom unparsed empty; four Flask automation enchant lines unparsed, applied supports recorded. This proves identity reporting and bounded partial behavior, not build certification or search superiority.

P1/P2/P3 remain partial: finish workflow stop/deadline/recovery and cross-path accounting/gates; unify scratch/local/multiple-scope request direction and architecture retention; integration-test trajectories on short real local search; then evaluate joint constructions on independent equal-resource tasks. No full suite, training, market/network collection or benchmark run.

Package33 final: automation restored enabled, pending0/active0; before/after snapshots research/lab/ui/checks/package33-{before,after}.json. Implementation commit 9d0e154; additional mandatory resistance control passed.

Координация после33: завершение подтверждено по session result и git. Актуальная передача NEXT-SESSION/SYSTEM-ROADMAP уточнена: приоритет cross-path request policy, multi-architecture refinement и real search/trajectory integration, затем P3/P4/P6. Изменена только документация; код/automation/model не менялись.

## Package34
Workflow supports bounded multiple verified architecture refinements (24 calculations permits 3x8), retains prior handoffs; multi-scope unknown accounting blocks unsafe reserve allocation. Real local search and workflow artifacts recorded in progress/delivery-reliability.md. No quality gain established: joint Jewel+Amulet package lost DPS; workflow delivered unconfirmed XML/quotes/guide. P1-P7 remain partial. Next: unify scratch request policy with local policy; real multi-prototype scratch refinement, route joint/equal-resource proof and acquisition knowledge integration. Avoid repeating robustness-only controls.

Координация после34: завершение подтверждено по session/git; NEXT-SESSION актуализирован для следующего большого scratch-to-refinement пакета. Не повторять multi-architecture scaffolding и local smoke без новой причины; нужны недостающие scratch/replay/равноресурсные доказательства. Только заметки, без изменения модели или automation.

## Package35 — bounded scratch handoff and fresh replay (2026-11-26)

Implemented shared request scoring in scratch tree screening/architecture selection, keeping diversity and Pareto. Generic DPS is a preference proxy only; boss/rare minimum constraints remain unknown without encounter metrics. Added bounded workflow generation-limit/screen/seed CLI controls and report selection identity. Fixed missing scratch status=done, which incorrectly recovered completed reports as failed and skipped refinement. Export replay now requests full output to avoid false missing-metric differences.

Real evidence: research/lab/designs/package35-scratch-fixed. Neutral Elementalist/Fireball, one architecture, three tree strategies, seed none, generation cap160/refinement16: actual148+10=158 reserved evaluations (including cache). Prior diagnostic run148; two fresh no-cache replays ran (first reduced-output comparison false negative, second full output valid, differences=[]). Final metrics Boss DPS413017/Rare643511, EHP35477, Physical maxhit6280, mana+8.4/s; retained prior completed prototype. XML/state/quotes and factual RU guide saved. Prices/acquisition unknown, certified=false. Sacrifice provider is unconfirmed with conditionSacrificeMinion=true; flask automation unparsed and uptime unconfirmed. Reproducible conditional calculation is not gameplay proof.

Syntax and12 targeted workflow/search-context tests pass. Initial concurrent workflow tests hit the live operation lock; rerun after generation passed. Active model unchanged; no training or external network.

P1/P2/P6 advanced but partial: only one real scratch architecture/refinement, no measured search benefit, fresh replay is a saved local integration artifact rather than automatic workflow stage. Several bounded refinements, multi-architecture real proof, complete automatic causal guide, scenario/provider correction, whole-construction equal-resource controls and knowledge acquisition integration remain. P3/P4/P5/P7 not completed by this package. Next large package should start from this reproducible scratch request, resolve Sacrifice/provider conditions, then compare genuinely distinct admissible scratch architectures, automatic fresh replay and causal guide, followed by controlled whole-construction comparison; do not repeat the already fixed missing-status diagnosis.

Передача после35 сохранена: NEXT-SESSION заменён компактным актуальным состоянием без цепочки противоречащих historical priorities; подробная история остаётся в progress и git. Проверены completed/idle последней сессии, fc2403e, чистый git до заметок и UI enabled/pending0/active0/search done. Новая рабочая сессия не запускалась. Следующий пакет: provider/config correction -> automatic fresh replay -> реальные distinct architectures/refinements -> causal guide -> equal-resource whole constructions.

Пакет36 — перепланирование (26.11.2026). План P1-P7/K0-K4/S0-S8 перенесён в archive/SYSTEM-ROADMAP-20261126.md; новый SYSTEM-ROADMAP — этапы E0-E7: гигиена и решения пользователя → табло сквозной выдачи (расширение существующего search-compare до design workflow) и baseline → достоверность метрик (Sacrifice, Flasks, config, fresh replay) → игровые наблюдения → поиск/архитектуры, гайд, крафт только по пробелам табло → обучение заморожено до входных условий. Причина: качество выдачи на независимых задачах не измерялось, обучение не дало принятой модели. Только документация; код, automation и модель не менялись.

Серия E0–E2 (26.11.2026, коммиты 64958e5…060a957): табло сквозной выдачи (`scoreboard`), baseline 5/10 валидных (independent 1/6); исправлены ложные расхождения replay, keystones в правилах механик, Sacrifice life cost, флаконы подтверждённого uptime в обязательных сценариях, единая модель ресурсов (on-hit, life cost, частота 1–2/с по утверждению пользователя), ложный отказ критериев запроса в blueprint, ремонты seed, недокачка utility-камней, причинный гайд (E5), камни у вендора (E6), флакон жизни с иммунитетом. Промежуточные табло: e2 3/10 (смена траектории поиска), fix1 4/10. fix2 (060a957) 4/10 — как fix1; против baseline: regression (elem, deadeye, slayer), improved guardian. Улучшение качества выдачи пока НЕ доказано. Детали и следующий шаг — NEXT-SESSION.md.

Серия S1 (26.11.2026, коммиты dbb4e08, 355dae7, ead3159; две параллельные сессии: progress/s1-author-unparsed.md, s1-seed-structural.md): ремонт маны, который не теряется (запасной путь получал 0 расчётов при остатке ≤8; повтор после атрибутов и kit-слоёв; слой, ломающий ману, не берётся; seed — снятие supports); ограничение отбора 35% (open skill съедал ~95/160); авторские нераспознанные строки seed как дельта (A–D); сокеты seed — только физические, ручные камни 1/0 сверх сокетов снимаются (F10); F9 master-моды → unknown; scratch без внешнего источника навыка не строится (F8); F7 отклонён пользователем. E0: `local_scope_allocation: adaptive` удалён, triples route+jewel+item выключены до E4. Прогноз и результат — progress/s1-scoreboard-prediction.md: табло s1 6/10 валидных (fix2 4/10), independent 3/6 (fix2 2/6), регрессий нет, вердикт inconclusive. После прогона: no-progress не считает not_evaluated/error и засчитывает первый passed; хвост scratch 5 расчётов (champion). S1b (0b9a133): урезанный вывод PoB содержит поля частоты/ресурсов (тотемы, мины, Repeats) — ремонт маны видел ложный профицит; сокеты seed по слотам. Табло s1b 7/10, но регрессии guardian/occultist/fireball (progress/s1b-scoreboard-prediction.md); после прогона: перезапись групп seed только при нужде, резерв финала seed, цвета гнёзд не ограничивают камни (3.29). Табло s1c: 7/10, independent 3/6, против s1 одна регрессия fireball −5% (цена ремонта маны; progress/s1c-scoreboard-prediction.md).

Серия S1, продолжение (26.11.2026, aa72277…7303c2b): резерв расчётов на ремонт до необязательных слоёв — **табло s1d 8/10, independent 4/6 (цель S1 достигнута)**; затем правила пользователя (главный навык ≥ 5 supports, supports по силе, мана подстраивается последней: leech → стоимость → Eldritch Battery → регенерация) и аудит механик против 3.25–3.30 (progress/mechanics-patch-audit.md; исправлено 6dcb026: белые гнёзда, Weapon 2 = 3, Alchemist's Mark, Dark Bargain, synthesised, Awakened; остальное — progress/mechanics-audit-plan.md). Табло s1e 7/10: полный 6L поднял стоимость маны seed (occultist, seed guardian) — нужен ремонт маны seed последним шагом.
# Resource contract checkpoint — 26.11.2026

H-019: восемь локальных native XML, 16 пересчётов imported/sustained; доказаны double-count on-hit и ложная EB affordability (117 > 13 Mana, но payable pool 356). Пользователь отозвал универсальный 2/с; default continuous PoB. Исправлены shared recovery/extractor/callers, отдельные payment/depletion diagnostics; подробности `progress/resource-contract-audit.md`. Matched lineage/provider normalization/seed repair/scoreboard остаются открыты; предшествующие dirty hunks mechanics audit не приняты.

- 26.11.2026: H-020 matched resource checkpoint: 4 hashed source→seed pairs, conservative external-provider intervention, finals null when scratch selected; Cyclone mana-leech deletion by level trim fixed, bounded repair +105.317 Mana/s at 118/118 points. 492/492 tests, 44.8 s. Details: progress/matched-resource-audit.md. E2/provider uptime and S3 remain partial.

- 26.11.2026: frozen S1f completed once: 6/10 valid, independent 2/6, 1793 calculations, 13.29 minutes, regression against s1e/s1d; no rerun/activation. Results: progress/s1f-scoreboard-prediction.md. Provider/action scope partial, S3 pending.

План качества после S1f обновлён по запросу пользователя: definition of done для ограниченного пользовательского выпуска, приоритет action/resource correctness и сохранения авторской схемы, затем comparable strength/seed-first/joint search/gear/guide/game evidence. Targeted corpus expansion и новые final reservations вместо роста счётчика; обучение frozen. Только документация, без изменения кода/прогонов/automation.

План дополнен по запросу пользователя: Timeless Jewels/Tattoos/Runegrafts как сквозная задача correctness/effective-tree identity, затем bounded joint search и exact acquisition pricing. Статическая поддержка pinned PoB подтверждена чтением кода; собственные validation/roundtrip/полезность не проверены. Возможный Runegraft mastery false rejection оставлен гипотезой. Изменена только документация; текущие незавершённые source edits другой сессии не затронуты.

## 26.11.2026 — architecture/comparison contract checkpoint

Implemented strict comparison eligibility and multi-axis card strength CLI (protocol frozen before tuning), cross-family seed rejection and explicit same-family revalidation metadata, resource assessment distinguishing affordability/continuous stress/unknown upkeep. Details and remaining scope: progress/architecture-comparison-contract.md. This is a foundation, not completion of roadmap package 1 or S3 acceptance; existing resource gates retained, no scoreboard/gain claim. Next: complete paid-event/provider extraction and delivery/guide gates; exact replay lineage before reference percentiles.

## 26.11.2026 — S1g integration checkpoint

2052782: bounded whole-link support probes, no applied-only filler, same-main Pantheon/distance preservation, resource assessment in state/guide. Full suite 501/501. Единственный scoreboard 1/10 valid, 0 certified: regression против S1f 6/10, S1e 7/10, S1d 8/10. Пользовательская приёмка не достигнута; повторов нет. Scope/selection sensitivity и shortlist budget — следующие blockers, не очередной mana repair. Подробности: progress/s1g-scoreboard-prediction.md.

План после S1g очищен по запросу пользователя: три главных приоритета — изоляция регрессии/восстановление выдачи, проверка измерителя Supports, безопасная интеграция с реальной приёмкой. Прежние широкие параллельные направления отложены; transformations/corpus/learning сохранены отдельным backlog. Только документация, код и исходы тестов/табло не менялись.

S1i in progress: exact workflow evidence and Ruthless continuous scope; see progress/s1i-exact-workflow.md. Tests505/505. Joint replacement opt-in, no production promotion. Frozen acceptance pending.

S1i665c5bf complete frozen evidence:6/10valid0certified1818calls; GroundSlam average3.346M, Cyclone44.154M preserved, Fireball394k still regression. Exact workflow diagnostic36calls included. Joint requested package remains incomplete/off by default; next alias-aware seed intent and author-first bounded whole replacement. See progress/s1i-exact-workflow.md and NEXT-SESSION.


## 26.11.2026 S1j

Author action identity/whole comparison and bounded opt-in joint implemented (55c6cb4). Fireball recovered596649boss, Cyclone/Skeletons retained. ONE frozen scoreboard5/10valid0certified1760calls, regression vs S1i/H/F from minion shortlist. Minion priority disabled afterward; isolated SRS control restored16561, no scoreboard replacement. Joint400 no additional gain, default off.42 raw snapshots and new XML/state/RU/quotes private; details progress/s1j-author-joint.md. Full suite before acceptance506/50653.53s; final isolated suite recorded in report. Main28/model unchanged; UI unavailable.

## 26.11.2026 — проверенная стабилизация, ограниченный результат

[Полный отчёт](progress/stabilization-resource-reservation.md). Final code62daa96, fingerprint 4c2083c3351cb9528a5b2de1848aa21b4284feed135f53fe57f9c713963e32c8;510/510tests52.205s. Три отдельные frozen versions с прогнозами:1783/1854/1854logical evaluations; первый выявил seed minimum, второй guide undefined. Финальный:6/10replay-valid,5request-fit,0certified,errors0. Все шесть final XML share/import/fresh replay и guide QA прошли,36 дополнительных metered calls. Official compareS1j/I/F regression из-за Skeletons EHP90004->76574 после исправления impossible reservation; не production upgrade/8of10. SRS497534/EHP64981/Mana+38.8, четыре сильных attack/spell пути сохранены. Четыре no-delivery имеют конкретные resource/life/support/provider/item/budget причины; unknown не pass/0.

Исправления: preserve Supports в resource repair; finite-only sustain split; independent negative reservation gate; untested recovery coverage; exact bounded Curse repair с normalized-baseline quota; total seed minimum до finish split; complete handoff metrics; explicit unknown explosion metadata. support_joint_search opt-in/off и marginal shadow сохранены. Private delivery-final/INDEX-RU.md:ready0/conditional6/no_delivery4. Main28/old active model unchanged; без сети/обучения/push. UI HTTP200/automationfalse/pending0/active0 через managed Node; supervisor запуск отклонён policy, GUI/auto-restart не проверены.
