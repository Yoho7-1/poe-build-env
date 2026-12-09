# S8 — сквозной путь, 26.11.2026

## Установленные факты до правок

`research/lab/designs/s8-e2e-20261125/run2.mjs` завершился; он больше не ждёт lock. `run2.log`: stage1 exit 3221225794 (Windows status 0xC0000142), затем ENOENT stage1/report.json. Сохранённые stage1 stdout/stderr пусты. Код Windows указывает на сбой инициализации процесса; конкретная причина пока не доказана. Нельзя объяснять отсутствие отчёта отбраковкой билдов или считать stage1 выполненным. Новый долгий прогон не запускался.

Пользователь сообщил, что после ожидания очереди завершил сессию Claude; прерывание вследствие закрытия сессии — возможное объяснение, не установленная причина. Подходящих ошибок в Application event log за минуту сбоя не найдено.

## Пакет после безопасной границы обучения

1. Зафиксировать pipeline/evaluate/active; сохранить UI automation и очередь, временно выключить automation только после завершения.
2. В CLI реализовать ограниченный переход prototype → local refinement; существующие generate, finalizeKits, automaticLocalSearch, quoteRequests/quoteDraft и acquisition переиспользовать. Сохранять исходный request и его ограничения.
3. Разделить verified export / выполненные критерии / подтверждённый бюджет. Кандидат только с неизвестным бюджетом может стать прототипом для проверки, но не доступным готовым билдом. Реальные hard failures исключают выбор. Неизвестная стоимость остаётся null; selected affordable не подменять техническим лидером.
4. Лимиты этапов и количества прототипов проверять до расчётов; partial/missing report/failed stage сохранять с причиной и лучшими завершёнными проверками. При отсутствии проверенного лидера refinement omitted. Выход дочернего процесса проверять прежде чтения report.
5. League проверять как контекст цен и acquisition (никакой автоматической доступности); при отсутствии доказательства вернуть unknown. Preferences ранжировать только по проверенным метрикам, cost unknown не считать нулём; неподдержанные критерии продолжать отклонять.
6. На конечном XML перечитать aura/support metadata и engine diagnostics, replay/state/mandatory scenarios. Выдать XML, цели/ограничения, quote-requests, RU-гайд и порядок улучшений. Без цен пользователя финальная стоимость unknown.
7. Проверка: один короткий E2E нейтрального готового XML, 1–2 целевых теста и node --check изменённых модулей. Без полного suite/benchmark и без 1000-calc rerun.

## Статус

Реализация не начата: обучение держит freeze. Полный S8 не доказан. Подробности текущего обучения — `model-training.md`.

## 27 — S8 workflow, 26.11.2026

Добавлен `design workflow`: ограниченные generation/refinement, handoff по точному сохранённому XML/state, отдельный условный prototype, quote requests/draft и русский гайд. Ошибки этапов сохраняются; отсутствующий report не читается как успешный; завершённый prototype сохраняется при сбое refinement. Unknown budget/acquisition/checks не сертифицируются. Null budget и пустые quotes без выдуманного market context поддержаны local-путём. Preferences принимаются обоими путями, cost unknown не ранжируется как ноль. Обязательный delivery gate не менялся.

Проверки: syntax изменённых модулей; local-packages 6/6 и design-workflow 2/2. Короткий реальный local smoke: refinement 9, robustness 3; neutral Boneshatter/Juggernaut fixture. Итог unconfirmed, prototype/state/quote-requests/quote-draft/guide-RU сохранены. Robustness partial/unknown (missing mandatory rare), items unknown, цены отсутствуют; selected null, certified false. Артефакты: локальный research/lab/designs/s8-workflow-smoke/final. Это не готовый игровой билд и не подтверждение бюджета. После добавления фактических Gems в гайд smoke повторён из кэша.

S8 полностью не закрыт: scratch→handoff→refinement реализован, но не проверен реальным scratch smoke; успешный импорт настоящих цен без пользовательских evidence не проверен. Нет доказательства полной progression и глобального оптимума. Следующий шаг — точечная проверка scratch handoff и loss-of-report/partial recovery, без массового поиска или новых цен. Старый run2 0xC0000142 — причина не установлена; больше не используется как штатный workflow.
