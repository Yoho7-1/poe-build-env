# Передача — 26.11.2026, серия S1 (после b64eced)

## Старт

Прочитать AGENTS.md, выполнить bootstrap, затем этот файл и HANDOFF.local.md. План — SYSTEM-ROADMAP.md (E0–E7); прежний P1-P7/K0-K4 — archive/SYSTEM-ROADMAP-20261126.md. Отчёты этой серии — progress/e0-optin-inventory.md, diag-unparsed-mods.md, diag-task-failures.md, e3-observe-protocol.md. Историю чата и большие отчёты целиком не читать.

Ветка wp2-wp9-corpus-generator, коммиты разрешены, push/PR нет. Учебный UI в режиме «только загрузка» (automation.enabled=false); поиск ссылок больше не включает обучение (вступает в силу после перезапуска сервера UI).

## Правила, изменившиеся в этой серии

- Полный `node --test` (≈475 тестов, ~45 с) — перед каждым коммитом пакета. Политика «только целевые» скрывала 9 красных файлов.
- Табло: `agent.mjs scoreboard tasks|run|show|rescore|compare`. Политика 160+24+30 расчётов на задачу, ~1 мин на задачу, ~10 мин на прогон. Во время прогона `poe-db/scripts`, `ui`, `data` не менять (fingerprint). `rescore` пересчитывает оценки по сохранённым отчётам без PoB.
- Генератор детерминирован при одном коде; изменение метрик меняет траектории поиска — сравнивать только целыми прогонами.
- Допущения пользователя (приблизительные) в BUILDING.md «Практика эндгейма»: частота навыка 1–2/с (модель берёт min(PoB, 2/с), рядом net_continuous), мана-флаконы не используются (отрицательная мана — дефект), флаконы подтверждённого uptime в обязательных сценариях, одна 6L, камни 20–21, вспомогательные недокачивают, обычные камни у NPC.

## Что сделано (коммиты)

E0: 64958e5, cccb267 (ложные расхождения replay; keystones в правилах механик — без них гейт не мог сертифицировать ни один билд), 50d7c3a. E1: табло + baseline. E2: f5da0d7 (Sacrifice life cost, флаконы), 74a43b3 (единая модель ресурсов: on-hit, life cost, use rate), 8f7b890 (критерии запроса в blueprint, неизвестные опции конфигурации seed, ман-фильтр в поиске, учёт расчётов табло), 344a419 (недокачка utility-камней), 060a957 (seed: урезка дерева, резерв, ASCII; причинный гайд E5; камни у вендора E6; флакон жизни с иммунитетом).

## Табло (research/lab/benchmarks/)

- scoreboard-baseline-20261126: 5/10 валидных (independent 1/6). Fireball baseline на самом деле невалиден (Sacrifice, жизнь ~2%).
- scoreboard-e2-20261126: 3/10 — регрессия Fireball/Deadeye/Cyclone из-за изменения траектории поиска (прототипы baseline Deadeye/Cyclone под новыми проверками валидны).
- scoreboard-fix1-20261126 (8f7b890+344a419): 4/10; впервые прошёл guardian-skeletons.
- scoreboard-fix2-20261126 (060a957): 4/10, тот же набор, что fix1 (jugg, necro, slayer, guardian). compare baseline→fix2: regression (elem, deadeye — нет прототипа; slayer — EHP/max hit ниже), improved guardian; fix1→fix2: без изменений. Ремонты seed (F2/F6/ASCII), гайд, камни у вендора и флакон метрик табло не изменили.

## Серия S1 (26.11.2026)

Коммиты dbb4e08…4fb574b; прогнозы и результаты — progress/s1-, s1b-, s1c-scoreboard-prediction.md; отчёты сессий — progress/s1-author-unparsed.md, s1-seed-structural.md, s1-mana-after-repair.md, s1-seed-sockets.md. Табло: fix2 4/10 → s1 6/10 → s1b 7/10 (регрессии) → **s1c 7/10, independent 3/6**, против s1 одна регрессия fireball −5% (цена ремонта маны). Главная находка: урезанный вывод PoB терял частоту тотемов/мин/Repeats — ремонт маны видел ложный профицит (pob.mjs selectedStats, тест pob-output-fields). Цвета гнёзд с 3.29 не ограничивают камни (BUILDING.md). F7 отклонён пользователем. Кэш расчётов сброшен изменением pob.mjs.

## Следующее

Цель S1 (≥8/10, independent ≥4/6) не достигнута.

1. Аудит механик: полный план — progress/mechanics-audit-plan.md (A–D); исправлено в 6dcb026: #2, #30, #37, частично #5/#12/#16.
2. Ремонт маны для seed последним шагом (leech → стоимость → Eldritch Battery → регенерация; supports не трогать): s1e потерял occultist и seed guardian из-за полного 6L. Затем hiero (мана −13/с после всех раундов, mandatory max hit ≥5000): ремонту маны нужны средства для тотемов (снижение стоимости, регенерация), иначе честный отказ.
3. champion Boneshatter: мана −40.9/с и Int для Anger — аура вне атрибутов класса (F8 п. 2: ауры по атрибутам класса вперёд).
4. Seed: оставшиеся отказы — `item_structural_failure`, требования атрибутов (fireball seeds: Str), `mechanic_skill_source_required` у seed Blade Blast; ремонт атрибутов для seed отсутствует.
5. `price-finalize.mjs`: дельта авторских строк для доводки от seed-основы (нужна передача origin).
6. Fireball: ремонт маны добавляет Clarity с запасом +56.5/с — дешевле ремонт дал бы больше DPS (кандидат E4).
7. E3: игровые проверки по progress/e3-observe-protocol.md (пользователь).

## Ограничения

Без новых API/ключей/серверов; цены не выдумывать; unknown не pass/0; личные builds/main и глобальные настройки не менять; ASCII filenames/Notes, RU guide UTF-8; tracked без абсолютных путей и личных данных.
