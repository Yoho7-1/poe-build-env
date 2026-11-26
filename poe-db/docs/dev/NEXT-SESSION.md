# Передача — 26.11.2026, план E0–E7, после 060a957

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

## Следующее

1. Почему seed-прототипы всё ещё не проходят после F2/F6: по каждой задаче fix2 выписать коды отказа seed (generation/report.json) и проверить, срабатывает ли урезка дерева.
2. Fireball/Deadeye scratch: мана не доходит до ≥0 после repairManaFromCorpus — ремонт маны должен добирать leech/регенерацию/снижение стоимости до нуля (сейчас condition вместо решения).
3. Остальные пункты diag-task-failures: F5 (резерв расчётов scratch при error seed), F7 (бюджетная задача: rares без котировок), F8 (champion open skill: requirements/skill source), F9–F11 после аудита. Пункт F3 отклонён (мана-флаконы не используются).
4. diag-unparsed-mods: A/B/D для авторских нераспознанных модов seed.
5. E0-инвентаризация: удалить `local_scope_allocation: adaptive`; выключить triples до E4; проверить mainSkills help.
6. E3: пользователь может начать игровые проверки по progress/e3-observe-protocol.md.
7. Не проверено: качество нового гайда глазами (тексты в tasks/*/guide-RU.md fix2).

## Ограничения

Без новых API/ключей/серверов; цены не выдумывать; unknown не pass/0; личные builds/main и глобальные настройки не менять; ASCII filenames/Notes, RU guide UTF-8; tracked без абсолютных путей и личных данных.
