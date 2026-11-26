# План: восстановить качество и довести до ограниченного выпуска

Актуальный результат S1j (negative acceptance:5/10valid0certified1760calls; SRS regression, minion priority затем отключён и local16561 восстановлен; общего production upgrade нет): authorActionIdentity по pinned granted effects и actual selection; author-first whole comparison, action-tag shortlist; opt-in joint single/pair с явной quota. Локальные controls: Fireball596649boss (S1i394064), Cyclone44.154M сохранён, Skeletons288273 сохранён. Joint400 не дал дополнительного выигрыша, default off. Подробности/прогноз единственного frozen scoreboard: progress/s1j-author-joint.md. Это отменяет старый пункт «identity/joint ещё не реализован», но не unknown utility/бюджет/сертификацию.

Редакция 26.11.2026 после S1g. Область PoE1/3.30/Softcore. Это единственный действующий порядок; прежние E/S/P/K обозначения в progress — история, не конкурирующие очереди. Цель: сильный проверяемый билд под запрос, exact XML и понятный гайд. Обещание глобального оптимума не является критерием выпуска.

## Состояние и решение

Актуальный пакет S1i665c5bf: exact workflow diagnostic и Ruthless continuous-average scope исправлены. Отчёт progress/s1i-exact-workflow.md — текущая evidence; ранние S1g диагнозы ниже являются историей, flat-probe root cause уже закрыт S1h. Full tests505/505. S1i6/10valid0certified1818calls; compareS1h inconclusive, compareS1f Fireball regression. Не production upgrade.

Исторический пункт S1i (реализация закрыта S1j; оценка пользы отрицательная, см. progress/s1j-author-joint.md) — author-first bounded совместные Supports и seed action intent: Fireball/Vaal Fireball alias обходит whole-author check, isolatedEcho->Archmage даёт реальную потерю. Exact final evidence автоматически сохраняется; не создавать ещё один diagnostic helper. Opt-in replacement пока НЕ принят, quota/author coverage не доказаны. Ground Slam removal знаки объяснены MAX-vs-AVERAGE pinned PoB, новая average evidence положительна. Cyclone не потерян. Модель frozen, UI endpoint4317 недоступен; main28 прежний.

## **Приоритет 1 — локализовать регрессию и восстановить рабочую выдачу**

1. Отдельно проверить вклад selected-main/scope, shortlist quota и нового обязательного support gate. Не смешивать их в очередной большой недиагностируемый прогон. Контрольная точка bdda3b8/S1f нужна для сравнения, не объявляется user-ready.
2. Добавить экспериментальный shadow/off путь для недоказанной политики либо точечно изолировать её изменения; полезные config/resource fixes сохранить. Сильный ранее проверенный кандидат не теряется до получения допустимой замены или доказанного нарушения актуальных требований. Не использовать старый непроверенный XML как обход gate.
3. Покрыть регрессии реальными integration controls: сильный seed не заменяется слабым fallback из-за исчерпания новой диагностической квоты; расходы не растут скрыто; отказ сохраняет конкретную причину. Не только mocked unit tests.

Приёмка: причинный диагноз и воспроизводимый рабочий путь без навязанной регрессии. Возврат одного лишь счётчика недостаточен: по задачам сравниваются сила, защита, constraints, unknowns и затраты. Это ближайший пакет; новые механики/манаремонты до него не приоритет.

## **Приоритет 2 — доказать, что измеритель Supports измеряет нужный навык**

Проверять exact main group/active skill/minion selection, damage scope/basis, scenario/conditions и engine outputs на baseline/каждой пробе. Known-sensitive positive control обязан изменять выбранный результат; irrelevant control не должен ошибочно становиться strong. Flat output по разным изменениям — diagnostic failure/unknown до установления причины, не nonpositive truth. Проверить несоответствие transient changes и сохранённого XML/selection/cache.

Замер полезности учитывает Damage/DoT/utility/conditions: applied metadata недостаточно, но отсутствие роста одного DPS также не доказывает бесполезность. Пять сильных Supports — правило пользователя; не заполнять связку вредящими/фиктивными Gems и не выбирать Supports по дешёвой мане. Сначала сохранить и проверить авторскую связку, потом искать замену. Независимые marginal gains не складываются как совместный выигрыш.

Приёмка: несколько реальных разных архетипов, включая ED/Cyclone и доступный minion или trigger control, exact baseline/modified/final evidence и понятные positive/negative/unknown. Отдельная диагностика до доказательства не становится новым обязательным фильтром всей выдачи.

## **Приоритет 3 — безопасно встроить улучшение и доказать пользу**

В одной заранее заданной квоте сбалансировать shortlist, проверку совместной связки и final replay; не забирать ресурсы без оценки coverage. Новая связка принимается только после проверки точного конечного XML с текущими providers/constraints. Сохранить причинную архитектуру seed, не сбрасывать нужные recovery/Pantheon/distance молча и не оставлять недоказанные buffs как факты.

Разделять affordability, continuous stress и evidence-based upkeep. Universal2/s запрещён; новые repair стратегии только для доказанных remaining deficits, bounded и после сильных Supports. Проблема маны не должна поглотить весь пакет.

Сначала реальные end-to-end regression controls, затем full tests на стабильном коде. После этого ОДИН frozen scoreboard с прогнозом и коммитом до run. Сравнить с S1g/S1f и индивидуальными references, учитывая изменённые правила. Никаких rerun до удачи. Если нет пользы или есть необъяснённая регрессия — новая политика остаётся off/experimental, вывод и evidence сохраняются, «улучшение» не объявляется.

Приёмка: несколько полезных реальных generator artifacts, origin lineage, exact fresh replay, сильные совместимые Supports, честные providers/resources/цены, без необъяснённых потерь прежних результатов. Не unit-pass вместо product acceptance.

## Следующий этап — сила относительно референсов и адаптация

После восстановления качества использовать existing build card replay/strength, не строить новый framework. Малый заранее выбранный cohort пересчитать на текущих exact XML; сопоставить skill/scope/scenario/providers/уровень/очки/правила/цену. При маломn — отдельные multi-axis deltas, не percentile; unpriced conditional не equal-budget winner. Существующий корпус730cards/584migrated со старыми hashes не готовая таблица эталонной силы.

Далее seed-first против scratch-first на одинаковом бюджете; потом deep refinement 2-3 архитектур и совместные tree/items/Jewels/Clusters, закрытие полезных coverage gaps. Каждое расширение — по обнаруженному ограничению и измеримому результату, не ради количества возможностей.

## Финальный этап — ограниченный качественный выпуск

Публично указать поддержанные archetypes/content/режимы и исключения. Готовый билд, условный прототип и обоснованный отказ — разные результаты. Exact XML/fresh replay, выполненные обязательные условия, понятный RU guide (действия, scaling, ресурсы, защита, слабости/uptime, покупки/альтернативы/unknown), import и stop/recovery/new-chat handoff. Непроверенная campaign progression явно omitted; не обещать полный leveling в ограниченном endgame выпуске.

Новые final-test families и критерии заморозить ДО настройки; старые scoreboard independent уже development/regression evidence. Цель >=80% полезно-валидных среди заранее объявленных поддержанных feasible задач; заведомо infeasible/неоценённые бюджетные случаи отдельно проверяются на корректный отказ. Размер/пороги до test, фактические числа и неопределённость открыто. Ключевые механики вне PoB проверить игрой либо исключить из готовых рекомендаций.

## Отложено, но не потеряно

- Timeless Jewels/Tattoos/Runegrafts: existing packet research/lab/effective-tree-controls-20261126 исполнен16calls; Int/Str deltas видны, Override intent в purchase manifest исправлен bdda3b8. Нужны effective PassiveSpec snapshots, normal/AlternateMastery identity с wrong-target/duplicate/unknown controls и mutation replay. До этого полная поддержка unknown. Подбор seed/socket и цены/доступность — отдельная задача после correctness. Если конкретный импорт блокируется этим дефектом — точечное исправление можно поднять раньше, не расширять весь поиск.
- Крафт/предметы/защита: only concrete output gaps; legality и exact acquisition, unknown price не0. Нормы корпуса не одинаковые обязательные defence templates для всех.
- Корпус: сначала metadata/provenance/семейства, targeted gap-based expansion и новые final reservations. Не массовый сбор и не ещё600абляций. Source popularity не proof correctness.
- Обучение frozen до проверенных addition/replacement/package trajectories и новых заранее разделённых families. Acceptance по качеству конечных билдов/эффективности расчётов; consumed contextual31final не использовать для tuning. После двух честных неудач модель убрать из critical path, оставить статистику.

## Правила работы и остановки

Один integration owner. Этот чат координирует, реализация в новых рабочих сессиях. Крупный пакет = законченный результат с небольшим числом зависимых изменений; не поручать одновременно десятки подсистем и не заканчивать только scaffolding.

Перед исходниками свежие jobs/freeze/UI, snapshot, preserve automation=false. Никаких изменений scripts/ui/data во время calculations acceptance/tests/scoreboard. Syntax/targeted в работе, full node --test перед code-package commit. Полный дорогой scoreboard только после локальных доказательств; отрицательный результат сохранять и выключать недоказанное, а не повторятьrun.

Commits законченных пакетов текущей ветки разрешены,push/PR/merge нет. Без новых API/ключей/серверов/сетевого сбора/обучения. Личные builds/main/глобальные настройки не менять. ASCII filenames/Notes,RUUTF8,tracked без личных путей/данных. Unknown не pass/0,omitted не отсутствие вариантов,PoB не игровой тест. История и evidence в SYSTEM-PROGRESS/progress, текущая передача NEXT-SESSION короткая и без конкурирующих приоритетов.
