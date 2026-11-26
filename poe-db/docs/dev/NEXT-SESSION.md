# Передача после пакета35 — 26.11.2026

## Режим работы и старт

Пользователь: этот координационный чат только анализирует результаты, сохраняет планы и запускает новые рабочие сессии. Реализация — в отдельных сессиях, максимально крупными законченными пакетами. Последняя рабочая сессия завершена; новых не запущено. Следующий исполнитель — единственный integration owner.

Прочитать AGENTS.md, выполнить bootstrap, затем этот файл и HANDOFF.local.md. План P1-P7 и K0-K4 — SYSTEM-ROADMAP.md; actual progress — SYSTEM-PROGRESS.md; подробности последних пакетов — progress/delivery-reliability.md, обучения — progress/contextual-learning.md, крафта — progress/s3-craft-routes.md. Историю чата и большие отчёты целиком не читать.

Последний implementation commit fc2403e; перед сохранением передачи git чистый. Предыдущие: ebd4699 (34), 9d0e154/b4fa8ab (33), 1e692a1 (32), 8ef90ce (31), f34c93e (30), 2508ee1 (29). Старые staged patches из backups не применять. Законченные commits в текущую ветку разрешены, push/PR/merge main нет.

Свежая проверка учебного UI после завершения35: automation enabled=true, pending0, active0, search done. Ничего не менять на основании этого старого снимка: перед новыми source edits проверить jobs/freeze, сохранить automation/queue, безопасно выключить automation и потом восстановить исходный режим/supervisor. Во время evaluation/compare код/данные не менять.

## Что действительно работает

32-34: общий lock workflow, durable partial-report recovery основа, nested mechanics unknown не certified, priced kit selection при null budget; exact XML/engine/contract/scenario/config robustness binding; suppression повторной stage robustness; request-aware local Beam и durable trajectories; до3 verified architecture refinements с равными bounded shares (минимум8calcs на branch, cap24 для3x8), сохранение prior handoff; unknown scope spend не0 и не разрешает резерв. Не делать заново.

35: общий request scorer подключён к scratch tree screening/architecture selection; bounded workflow generation limit/screen/seed; исправлен отсутствующий scratch status=done, который ошибочно помечал completed stage failed и пропускал refinement. Export replay запрашивает full output, чтобы не было ложных расхождений отсутствующих метрик. Generic DPS лишь proxy приоритета, boss/rare minimum без encounter metrics остаётся unknown.

Реальный путь request -> scratch -> refinement -> XML/state/quotes/гайд доказан на ОДНОЙ neutral Elementalist/Fireball архитектуре, seed none, три tree strategies. Каталог research/lab/designs/package35-scratch-fixed: request.json, report.json, prototype.xml, prototype-state.json, guide-RU.md, quote-requests.json, quote-draft.json, fresh-replay.json, generation/ и refinement-0/. Actual generation148 + refinement10 =158 reserved evaluations, включая cache. Был предшествующий диагностический run148 и два no-cache replay: первый с reduced output дал ложный missing-metric diff, исправленный full replay valid/differences=[]. Не суммировать158 как полный расход всех отладочных запусков.

Условные метрики сохранённого XML: Boss DPS413017, Rare643511, EHP35477, Physical maxhit6280, mana+8.4/s. Prior completed prototype retained. Prices/acquisition unknown, certified=false. conditionSacrificeMinion=true при неподтверждённом provider; flask automation lines unparsed, uptime unconfirmed. Это воспроизводимый условный расчёт, не игровой тест или готовность билда. Не повторять эти числа как доказанное игровое качество.

Проверки35: syntax,12 targeted workflow/search-context pass. Первоначальные конкурентные workflow tests упёрлись в live operation lock, после завершения generation перезапуск прошёл. Fresh replay пока отдельный integration artifact, НЕ автоматическая final stage workflow.

34: real local search15calcs/3trajectories с parent/result SHA; Jewel+Amulet package исполнился, но потерял DPS/EHP. Это не полезная route+Cluster+item triple и не equal-resource advantage. Полезность поиска на независимых задачах НЕ доказана.

## Модель и знания

Active b5b35fd34d122cc399252856 сохранён. Последний старый657-build candidate rejected; contextual challenger31 тоже не доказал улучшения. Provenance/eligibility новых snapshots:409reports/30421rows admitted,249 excluded с raw preservation. Contextual31 final split consumed: не настраивать по нему/не объявлять новым test. Никакого нового обучения или очереди600абляций. Task-specific trajectories сейчас training_eligible=false; P5 требует проверенных addition/replacement/package labels и mastery identity, не removal tiers под другим именем.

29-30: typed knowledge indices/source links, Bench782/9handler families,42Harvest entries и resource costs, item-goal one-step Bench/Harvest probes, bounded route samples. Unknown unlock locations и swap Lifeforce identities не заполнены. Старые3.29provenance не превращать в verified3.30. Полной multi-step acquisition/search integration нет.

## Следующий большой пакет — от этой точки

1. Сначала исправить/проверить Sacrifice provider и source/config consistency на воспроизводимом35 request. Не включать buff условие без основания, не маскировать неизвестность pass. Проверить Flasks/uptime, сохранить unsupported automation отдельно. После корректировки заново получить честные метрики.
2. Интегрировать автоматический bounded fresh replay конечного XML, full output, exact binding, diagnostics и calculation accounting/recovery. Не довольствоваться существующим SHA check или повтором missing-status диагностики.
3. Доказать несколько действительно различных admissible scratch architectures и несколько actual refinements с существующей квотой. Минимальные work units рассчитать заранее, не1000calcs вслепую. Request policy едина scratch/local/scopes; unmet minima/unknown не pass. Не реализовывать повторно multi-architecture scaffolding.
4. Автоматический причинный guide по реальному XML: skill/supports/scaling/resources/defence/слабости/uptime/сценарии/unknown/tradeoffs/следующие изменения. Полную campaign progression не выдумывать, omitted явно.
5. Далее controlled equal-resource whole-construction comparison и P3/P4: route+ветви+socket+Jewel/Cluster+item как подсистема, ordinary vs joint варианты; знания крафта подключать через legality engine. До теста фиксировать гипотезу/условия, результат не cherry-pick. Occupied/nested Clusters/Bloodline остаются omitted до доказанного replay.
6. Затем P5 на реальных task-specific evidence и P6 progression, P7 protocol/family splits заранее. Не обещать лучшие в мире билды по одному smoke. Сравнение скриншотов лишь гипотеза, не training truth или метрика красоты.

Сохранять прогресс после крупных частей, несколько commits за рабочий заход допустимы. В финале exact evidence, что completed/partial/omitted, actual budgets, git clean и automation restored. Не заканчивать после одного маленького scaffolding fix, если остальная работа доступна.

## Ограничения

Без новых API/ключей/серверов/сетевого сбора; цены не выдумывать, conditional useful artifact допустим. Личные builds/main/глобальные настройки не менять. Unknown не pass/0, omitted не отсутствие вариантов. Model/budget/mechanics gates не ослаблять. FullDPS/CombinedDPS разные scopes. Syntax +1–2 targeted группы и короткие интеграционные runs по новой причине; без full suite/большого benchmark/массовой абляции. ASCII filenames/Notes, RU guide UTF8; tracked без личных absolute paths/данных. Частные research/data не публиковать.
