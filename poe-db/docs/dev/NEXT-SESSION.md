# Передача после пакета35 — 26.11.2026

## Режим работы и старт

Пользователь: этот координационный чат только анализирует результаты, сохраняет планы и запускает новые рабочие сессии. Реализация — в отдельных сессиях, максимально крупными законченными пакетами. Последняя рабочая сессия завершена; новых не запущено. Следующий исполнитель — единственный integration owner.

Прочитать AGENTS.md, выполнить bootstrap, затем этот файл и HANDOFF.local.md. План — SYSTEM-ROADMAP.md (этапы E0–E7, редакция 26.11.2026; прежний P1-P7/K0-K4 — archive/SYSTEM-ROADMAP-20261126.md); actual progress — SYSTEM-PROGRESS.md; подробности последних пакетов — progress/delivery-reliability.md, обучения — progress/contextual-learning.md, крафта — progress/s3-craft-routes.md. Историю чата и большие отчёты целиком не читать.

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

## Следующая работа — по новому плану (SYSTEM-ROADMAP.md)

Порядок изменён 26.11.2026: сначала измеритель качества сквозной выдачи, затем исправления, проверяемые им. Прежний список «следующего пакета» не потерян: Sacrifice/Flasks/fresh replay вошли в E2, несколько архитектур и совместные конструкции — в E4, причинный гайд — в E5, крафт — в E6, обучение — в E7.

1. **E0 (короткая сессия).** Получить у пользователя два решения: судьба поиска через poebuilds.cc и режим очереди обучения (автоматическая или только загрузка). Составить и замерить быстрый smoke; один раз замерить время полного `node --test`. Таблица opt-in функций без доказанной пользы: keep / disable / remove с проверкой использования.
2. **E1.** Расширить `search-compare.mjs` до уровня `design workflow`: 8–10 нейтральных задач (переиспользовать 8 семейств S7, добавить DoT и trigger/mine/totem, бюджет null и малый, задачи с обязательным минимумом и с запретом механики), метрики сквозной выдачи, split validation/independent до первого прогона. Сначала замерить одну задачу, затем согласовать с пользователем бюджет и время прогона baseline.
3. **E2** на baseline E1: Sacrifice provider, Flasks/uptime, аудит включаемых по умолчанию config-условий, автоматический fresh replay финального XML.
4. **E3** идёт параллельно силами пользователя: игровые проверки механик `not_modelled`/`unparsed` с прогнозом до проверки.

Каждый пакет поиска/выдачи до реализации записывает ожидаемый эффект на табло. Сохранять прогресс после крупных частей, несколько commits за заход допустимы. В финале — что completed/partial/omitted, фактические бюджеты, git clean и automation восстановлен.

## Ограничения

Без новых API/ключей/серверов/сетевого сбора; цены не выдумывать, conditional useful artifact допустим. Личные builds/main/глобальные настройки не менять. Unknown не pass/0, omitted не отсутствие вариантов. Model/budget/mechanics gates не ослаблять. FullDPS/CombinedDPS разные scopes. Syntax +1–2 targeted группы и короткие интеграционные runs по новой причине; без full suite/большого benchmark/массовой абляции. ASCII filenames/Notes, RU guide UTF8; tracked без личных absolute paths/данных. Частные research/data не публиковать.
