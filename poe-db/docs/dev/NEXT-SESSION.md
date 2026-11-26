# Передача — 26.11.2026, восстановление после S1g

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
