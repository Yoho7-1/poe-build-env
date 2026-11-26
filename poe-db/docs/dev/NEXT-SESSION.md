# Передача — 26.11.2026, S1h RUNNING

## Срочная актуальная заметка

Пользователь попросил сохранить передачу из-за остатка токенов. Единственный integration owner, новых сессий не создавать. Текущий законченный code package — **e9f5a43**, полный `node --test`: **502/502**, 43.29 s. Прогноз закоммичен в progress/s1h-scoreboard.md ДО run. Git clean перед этой заметкой. Active model прежняя b5b35fd34d122cc399252856; UI automation=false, running/stopping UI jobs до начала не было; backup support-scope-recovery сделан.

**СЕЙЧАС ИДЁТ единственный авторизованный frozen scoreboard S1h**, политика 160+24+30, output `research/lab/benchmarks/scoreboard-s1h-20261126`, log `research/lab/s1h-run.log`. Процесс запущен через exec, session_id 98941 (может быть недоступен новой сессии; проверять log/scoreboard.json и процесс). НЕ менять scripts/ui/data до окончания. НЕ запускать второй scoreboard; текущий дождаться. Snapshot на момент записи: 5 строк, все passed, certified ещё не проверен: Ground Slam 1.706M boss / EHP143241 / Mana+47; Fireball394064 /35230/+52.4; SRS16561 /25024/+14.4 (слабый результат! pass не сила); Barrage2.196M /39699/+12.8; Cyclone44.154M /84645/+101.5, weakest11361. Сейчас Guardian. Это не окончательные 10/10 и не выпуск.

Причина flat probes **доказана**: design-generate bestDps использовал damageOf=max(FullDPS, selected effective DPS), FullDPS мог принадлежать другим retained groups. ED controls на исходном seed: selected1179363 ->1580343 Void Manipulation, Brutality ->0, старый best во всех случаях3236095. Skeletons selected146992 ->212459 Minion Damage, Controlled Destruction69438, старый best94378224 и ошибочный player scope. Cyclone10700311 ->14732050 Melee Physical Damage, Void Manipulation без изменения. Все9 transient/save/fresh replay пар совпали. Raw/private JSON+XML `research/lab/support-scope-recovery-20261126`, воспроизводящий скрипт `research/lab/support-scope-controls.mjs`. Это author config, НЕ точное воспроизведение нормализованного946762 из S1g; отдельный normalized контроль ещё нужен. Skeleton fixture имеет socket warnings и не считается valid build. H-022 с прогнозом записан через lab до controls, ещё не resolved.

Изменения e9f5a43: selectedDamage в analysis-core с explicit main_skill.minion; generation bestDps читает selected scope; shortlist reserve=0; probe-stage mandatory marginal gate снят (shadow), filler не возвращён. Same-action seed сначала проверяет whole author architecture, сохраняет enabled gems level/quality при >=5 applied Supports, positive selected damage, без supportProbeVeto; полный финальный набор constraints продолжает действовать. Это НЕ доказательство силы каждого Support. Сохранены config/resource fixes. Final shadow removal evidence добавлен в generation prototype `final_support_evidence`, bound к exported state key/calculation/selection/scenario, spare budget only, omitted_budget=unknown. Оно пока не гарантирует evidence на workflow artifact ПОСЛЕ последующего refinement: обязательно проверить! Unit test selected-damage добавлен, реальные controls private. Код других gates не отключён.

Дальше после завершения run: собрать итог и compare S1f/S1g, без повторного запуска/тюнинга до удачи. Проверить несколько НОВЫХ artifacts этого run: lineage, exact FINAL XML/replay/supports/main/scenario/warnings/unparsed/resources/providers/RU guide; отдельно marginal evidence после workflow refinement (возможный пробел). Сопоставить силу/constraints/unknowns/costs; Cyclone prelim восстановился с S1g100901 и S1f34212062 до44.154M при Mana+101.5, но пока не итоговая приёмка. SRS слабый и цены unknown не бесплатны. Сделать точный normalized ED946762 контроль. Записать результат H-022 через lab, actual progress/SYSTEM-PROGRESS/NEXT-SESSION на месте, сохранить raw evidence. Пакет всё ещё experimental до анализа потерь, не user-ready. Никаких source/data изменений во время текущего run. Ниже прежний контекст, где противоречит — эта заметка актуальнее.

## Начать отсюда

AGENTS -> bootstrap -> этот файл и HANDOFF.local -> SYSTEM-ROADMAP. Главные приоритеты: (1) изолировать регрессию и восстановить выдачу; (2) доказать корректность измерителя Supports; (3) безопасно встроить улучшение и проверить конечный результат. Референсы, seed-first, глубокая доводка и выпуск следуют после восстановления. Новые механики, крафт и обучение отложены, backlog сохранён в roadmap.

Код 2052782, результат 12225b6: экспериментальный checkpoint, 1/10 valid против S1f 6/10, 0 certified, 1593 evaluations / 9.89 min. Tests 501/501, git был чистый. Прогноз и результат — progress/s1g-scoreboard-prediction.md. Это не принятая пользовательская версия. Не повторять табло до удачи.

## Следующий большой пакет

- Разделить вклад нового support gate, резерва quota и selected scope. Изолировать неудачную политику, сохранив независимые корректные исправления. Доказанные resource/mechanics/budget constraints не отключать; старый непроверенный XML не считать pass.
- ED: baseline и восемь applied probes дают 946762 DPS. Причина неизвестна; это не доказательство нулевой полезности. Проверить known-sensitive controls, exact active selection, scenario/scope, cache, transient changes и экспорт.
- Резерв whole-link до трети квоты потерял shortlist coverage. Сильная авторская связка сохраняется до проверенной замены или доказанного нарушения требований. Marginal evidence нужно для final XML, не только промежуточной стадии. Не менее пяти сильных Supports, не выбирать/снимать ради маны. Utility/non-DPS вклад не автоматически fail.
- Сначала реальные end-to-end controls, затем full tests, затем один frozen scoreboard с заранее закоммиченным прогнозом. При отрицательном результате политика остаётся off/experimental; не добавлять гейты и не повторять прогон до выигрыша.

## Уже сделано — не повторять

bdda3b8: build card replay (exact conservative XML, fresh replay, support probes, RU guide). Conditional ED 447214 -> 1581974 DPS (upkeep/acquisition unknown); Cyclone -98.2 -> +105.3 Mana/s ценой около 2.7% DPS. Evidence: progress/matched-replay-results.md и research/lab/matched-replay-20261126. Диагностический выигрыш не равен улучшению генератора.

0823850: comparison eligibility и action-family seed guard; полный provider contract ещё не завершён. a493dda: double-count on-hit и EB payable pool исправлены; universal 2/s отозван. Default — continuous PoB, upkeep unknown без evidence. 8349363: recovery nodes сохраняются при trim. У 584 migrated corpus XML хеш расходится с historical calculation input; перцентили без fresh references не строить.

Transformations: research/lab/effective-tree-controls-20261126. Контроли выполнены, Override acquisition intent добавлен. Effective-node/mastery validation ещё требует доказательств; оптимизацию всех Timeless seeds не начинать. Старые E/S/P/K — история, не параллельные очереди.

## Ограничения

Один integration owner; прежние сессии завершены. UI load-only, automation=false, активная модель прежняя. Перед правками свежие jobs/freeze, snapshot и сохранение false. Full node --test перед code-package commit, syntax/targeted во время работы. Freeze исходников/данных при acceptance calculations и scoreboard. Commits разрешены, push/PR/merge нет. Без новых API/сетей/обучения/массовых абляций; private main и глобальные настройки не менять. Unknown не pass/0, omitted не пустой pool. Raw/private evidence сохранять, tracked без личных путей. Финал: actual before/after, tests/commits/artifacts, git clean, UI false, old active и короткий следующий шаг.
