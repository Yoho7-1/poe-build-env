# Передача — 26.11.2026, после S1f и объединённого плана качества

## Текущий приоритет

**Выполненный пакет H-021:** [matched-replay-results.md](progress/matched-replay-results.md). Три семейства свежо пересчитаны; две реальные conditional matched intervention пары: Cyclone recovery repair и ED support restoration. Private XML/evidence/RU guide: `research/lab/matched-replay-20261126`. ED 447214->1581974 DPS с пятью измеренными Supports, но continuous Mana/s -144.7; upkeep unknown. Cyclone -98.2->+105.3 Mana/s при потере 810090 DPS, defence без изменений. Author->seed различия level/points/config не скрыты и исключают честный strength rank. Следующий пакет подключает доказанную relevance к same-family adaptation/shared provider gates; не повторять whole cohort. Табло не запускалось: search/generator policy не менялась. Transformation purchase coverage исправлена; mastery semantics требуют effective-node snapshot, не обхода gate. Детали, тесты и ограничения — в отчёте.

План качества обновлён в SYSTEM-ROADMAP: action/resource contract + сохранение авторской архитектуры -> сравнимая сила против корпуса -> seed-first -> глубокая доводка -> достижимость/защита -> ограниченный качественный выпуск; обучение после входных условий. Ближайший пакет заканчивает matched/providers/action часть и начинает comparison eligibility; не наслаивать новые способы ремонта маны. Корпус расширять только по inventory gaps и для новых заранее зарезервированных final-test families, не массовыми абляциями. S1f6/10 — regression, старые independent уже использованы для разработки; новый untouched test нужен отдельно. Код последних сессий сохранён, планирование не запускает новую сессию/табло.

## Дополнение к плану: преобразованное дерево

SYSTEM-ROADMAP, пункт1а: проверить Timeless Jewels/Tattoos/Runegrafts в exact XML и effective tree, сохранность после адаптации, fresh replay, собственные gates/identity и price/acquisition. Возможный false mastery rejection Runegraft — гипотеза, нужен positive/negative control. Расчёт уже заданного Jewel/override не равен полноценному поиску seed/socket/замен. Корпусное сравнение учитывать transformation identity; до доказательства coverage unknown/conditional. Подбор совместно с ветвями/вещами — пакет4, получение/цены — пакет5. Не отвлекать текущий action/resource пакет полной реализацией поиска всех seed.

## Старт

Прочитать AGENTS.md, выполнить bootstrap, затем этот файл и HANDOFF.local.md. План — SYSTEM-ROADMAP.md (E0–E7 и приоритет пользователя S1–S8); история — SYSTEM-PROGRESS.md. Историю чата и большие отчёты целиком не читать.

Ветка wp2-wp9-corpus-generator, коммиты законченных пакетов разрешены, push/PR нет. Учебный UI в режиме «только загрузка».

**Историческая проверка (закрыта b54fe8c):** сессия «Все пункты аудита механик (A–D)» могла ещё работать или оставить незакоммиченные правки в `poe-db/scripts` — `git status`, `git log`, статусы в progress/mechanics-audit-plan.md. Не править её файлы, пока она не закончила; табло не запускать, пока её код в работе.

## Правила (действующие)

- Полный `node --test` (~484 теста, ~45 с) — перед каждым коммитом пакета; во время работы `node --check` и целевые тесты.
- Табло: `agent.mjs scoreboard run|show|compare`, политика 160+24+30, ~15–20 мин на прогон (кэш расчётов сброшен изменением pob.mjs). Во время прогона `poe-db/scripts`, `ui`, `data` не менять. Перед прогоном — прогноз в progress/<run>-scoreboard-prediction.md и коммит; после — результат там же.
- Генератор детерминирован при одном коде; изменение метрик меняет траектории поиска — сравнивать целыми прогонами.
- Правила пользователя (BUILDING.md «Практика эндгейма»): частота по умолчанию continuous PoB; меньшая частота требует явного обоснованного scenario assumption; мана-флаконов нет; **главный навык — минимум 5 supports, supports выбираются по силе, ради маны их не снимать и не подбирать**; **мана подстраивается последней**: leech → снижение стоимости → редко Eldritch Battery → регенерация (по ситуации); много времени на ману не тратить; **цвет гнезда с 3.29 не ограничивает камни** (+10% качества при совпадении); одна 6L, камни 20–21, утилиты недокачивают, обычные камни у NPC; F7 отклонён (rares без котировок в бюджетной задаче — отказ).
- Прежде чем спорить с пользователем о механике — проверить патчноуты 3.28–3.30.

## Серия S1 (26.11.2026)

Прогнозы и результаты — progress/s1-…s1e-scoreboard-prediction.md; отчёты сессий — progress/s1-author-unparsed.md, s1-seed-structural.md, s1-mana-after-repair.md, s1-seed-sockets.md, mechanics-patch-audit.md.

| Табло | Валидных | Independent | Главное |
|---|---|---|---|
| fix2 | 4/10 | 2/6 | исходная точка |
| s1 | 6/10 | 3/6 | ремонт маны с минимумом расчётов, ограничение отбора, авторские моды дельтой |
| s1b | 7/10 | 3/6 | урезанный вывод PoB терял частоту тотемов/мин/Repeats (pob.mjs selectedStats); регрессии seed |
| s1c | 7/10 | 3/6 | регрессии s1b устранены; fireball −5% — цена ремонта маны |
| **s1d** | **8/10** | **4/6** | резерв расчётов на ремонт до слоёв — **цель S1 достигнута** (champion новый) |
| s1e | 7/10 | 3/6 | правило ≥ 5 supports: полный 6L поднял стоимость маны seed — occultist и seed guardian потеряли билд; белые гнёзда DPS не изменили (не разобрано) |

Аудит механик против 3.25–3.30: исправлено в 6dcb026 — белые гнёзда у сгенерированных предметов, Weapon 2 = 3, Alchemist's Mark, Dark Bargain, synthesised недоступны, Awakened исключены. Остальное — progress/mechanics-audit-plan.md (A–D), в работе у отдельной сессии.

## Следующее

Ресурсный checkpoint: `progress/resource-contract-audit.md`, H-019. Пользователь отозвал универсальный предел 2/с: default теперь continuous PoB. Исправлены double-count on-hit и ложная affordability EB (payable pool). Восемь локальных XML × imported/sustained; это ещё не matched author→seed→final аудит. Предшествующие 11 dirty файлов аудита механик не включать в чужой коммит; принять аудит перед scoreboard. Полный объединённый пакет (нормализация providers/action contract, bounded seed repair, frozen scoreboard, затем S3) остаётся незавершённым.

1. Audit checkpoint интегрирован b54fe8c; A–D целиком не завершён. Matched checkpoint H-020: progress/matched-resource-audit.md; четыре source→seed пары, несовпадающие scratch finals не присоединены. Cyclone trim удалял Mana Leech; bounded repair подтверждён. S1f завершён: 6/10 valid, regression к s1e/s1d; результат: progress/s1f-scoreboard-prediction.md. Не повторять до удачи.
2. **Ремонт маны seed последним шагом** (supports не трогать): у seed сейчас ремонта маны нет. Средства в порядке пользователя — leech, снижение стоимости, Eldritch Battery, регенерация; корпусный ремонт scratch для seed не подходит (перестраивает предметы/дерево автора). Цель — вернуть occultist (seed 951k, мана −57.3/с) и seed guardian (288k, `cannot_pay_cost` 32 < 45).
3. hiero (мана −13/с, mandatory max hit ≥ 5000) и champion (мана, Int для Anger) — тот же ремонт маны последним шагом; аура по атрибутам класса вперёд (F8 п. 2).
4. Почему белые гнёзда не изменили DPS scratch-задач (ожидалось −5–15%): проверить, доходит ли `W` до XML (`physicalSocketPlans` → `socketedItemText`) и применяет ли PoB 2.68.1 бонус качества за цвет.
5. Seed: `item_structural_failure`, требования атрибутов (fireball seeds: Str), `mechanic_skill_source_required` у seed Blade Blast; ремонта атрибутов для seed нет.
6. `price-finalize.mjs`: дельта авторских строк для доводки от seed-основы (нужна передача origin).
7. Далее по плану пользователя: S3 (перцентиль силы против корпуса) → S2 (старт от сильнейших реальных билдов) → S4/S5 → S6 → S7; S8/E3 — игровые проверки пользователя (progress/e3-observe-protocol.md).

## Ограничения

Без новых API/ключей/серверов; цены не выдумывать; unknown не pass/0; личные builds/main и глобальные настройки не менять; ASCII filenames/Notes, RU guide UTF-8; tracked без абсолютных путей и личных данных.

## Integration checkpoint — architecture/comparison

Current implementation/remaining scope: progress/architecture-comparison-contract.md. New card strength CLI requires explicit normalization/replay evidence; legacy cards remain unknown. Cross-family seeds excluded; same-family changes still need provider revalidation. Resource assessment is explanatory; shared gates not migrated. Finish action/provider contract and support usefulness before the next frozen scoreboard. S3 reference replay lineage is a prerequisite; do not reuse stale card calculations as current XML strength.
