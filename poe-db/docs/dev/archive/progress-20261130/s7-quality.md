# S7, первый срез: честное сравнение поиска и версии модели

Дата: 25.11.2026. Статус: код и целевые тесты; большой прогон не выполнялся, прирост обучения не доказан.

## Что работает

### Контракт сравнения — `scripts/search-compare.mjs`

- `declareComparison` замораживает протокол до первого расчёта: задачи (с `request_sha256`), бюджет на сторону, пороги, fingerprint, входы (cards/model hash), id сторон. `protocol_sha256` связывает всё; `verifyProtocol` отвергает правку после объявления.
- Уровни доказательства: `program_test`, `validation`, `independent`. Задача `independent`, чья signature совпадает с validation или обучением (`trainingSignatures`), отклоняется на объявлении (утечка). Разные реализации одной Ascendancy разрешены.
- `runComparison`: каждая сторона каждой задачи получает новый `calculationControl({limit: budget_per_side})` и тот же budget. Прямые вызовы PoB учитываются этим control; вложенный control (`generate`) отчитывается через `calculations.{used,budget}` и суммируется. Fingerprint проверяется до и после каждой стороны; при изменении — ошибка, промежуточный отчёт сохраняется. Запись в существующий каталог запрещена.
- `classifyPair` → `improved | unchanged | regression | inconclusive` с причинами:
  - неравный, неизмеренный или превышенный бюджет → `inconclusive`, `fair:false`;
  - baseline допустим, candidate нет → `regression`; обратное → `improved (new_valid_result)`;
  - нарушенное ограничение (`within_budget`, `resources_ok`) → `regression`; неизвестное у candidate → `inconclusive`; `null` никогда не считается выполненным;
  - любая метрика ниже `keep_ratio` → `regression`. На одинаковом замороженном запросе компромисс метрик — регрессия алгоритма, а не законный компромисс пользователя (тот требует другого запроса).
- `summarizeComparison`: несправедливый бюджет → `inconclusive`; любая регрессия на любом уровне → `regression`; доля inconclusive выше порога или мало independent-задач → `inconclusive`; `improved` только при `min_improved_independent` улучшениях на independent-задачах. `keep_baseline` истинно для всего, кроме `improved`.
- `searchCompareCommand(['verify'|'summary', dir])` читает только сохранённые артефакты; итог пересчитывается из строк, поэтому вручную исправленный статус не проходит.

### Сравнение поиска на нейтральных задачах — `scripts/bench-design-search.mjs`

- `compareDesignSearch({out, budget, variants, cases, thresholds})` на тех же восьми нейтральных случаях: первые четыре — `validation` (пересекаются с генераторной проверкой learning), остальные — `independent`. Вариант задаёт только поля запроса/опции генератора; `budgetCalcs` и `out` выставляются после опций, поэтому вариант не может изменить бюджет. По умолчанию `joint_search` false/true, как в S0. Модель зафиксирована через `POE_LEARNING_MODEL`. Старая `benchmarkDesignSearch` (S0) не изменена.

### Версии и откат — `scripts/learning.mjs`

- `research/lab/learning/activation-history.json` (только добавление): каждая активация записывает `basis` — `initial_baseline`, `accepted_evaluation` (sha256 файла оценки) или `previous_active` (старый откат к предыдущей). История пишется до `active.json`: сбой оставляет лишнюю запись, но не активацию без записи. Для старого `active.json` без истории известны только текущая и предыдущая версии.
- `rollbackTo(id, {expected})` / `learning rollback --to <id> --expected <active>`: та же блокировка и проверка ревизии, что и в `activate`; цель должна раньше быть активной и иметь записанное принятие — accepted-оценку этой же модели (`candidate` и `model_sha256` совпадают) или статус начального baseline. Отклонённую или не оценённую версию так активировать нельзя. Путь accept не изменён: кандидат без принятой оценки по-прежнему не активируется.
- `learning history` — активная версия и записи истории. Старый `learning rollback --expected` (к предыдущей) и откат в UI работают как раньше и теперь тоже пишут историю.
- `model-order.mjs` и `model-quality.mjs` не менялись: выбор модели и контроль качества уже проверяют контрольные суммы; новые ограничения там не понадобились.

## Проверки

- `node --check` для `search-compare.mjs`, `bench-design-search.mjs`, `learning.mjs`.
- `node --test test/search-compare.test.mjs test/bench-design-search.test.mjs` — 5/5. Временные каталоги, заглушки вычислителей; реальная модель и `research/lab/learning/` не затронуты.
  - Неравный бюджет (изменённая строка с собственным лимитом 50) → `inconclusive` и вердикт `inconclusive`; компромисс метрик → `regression` и вердикт `regression`; утечка independent → ошибка объявления; изменённый протокол → ошибка проверки; повторная запись → отказ.
  - Обе стороны `compareDesignSearch` получают одинаковый `budgetCalcs`; изменение fingerprint останавливает сравнение.
  - Откат: конфликт ревизии, отказ для отклонённой версии, успешный откат к baseline и к принятой версии, история и снятие блокировки.

## Ограничения

- Большое сравнение не запускалось; вердиктов по реальным вариантам нет. Восемь задач (4 independent) — минимум для проверки контракта, а не статистическое доказательство.
- Сторона с вложенным control сама обязана передавать остаток бюджета, если до этого делала прямые расчёты во внешнем control; иначе превышение отмечается как `budget_exceeded` → `inconclusive`.
- `within_budget` для нейтральных задач без денежного бюджета — `null` (неизвестно).
- Откат использует решение, записанное в момент принятия, а не пересчитывает `decideUpdate`: хэш набора контроля качества со временем меняется. Повторная оценка старой версии на текущем коде остаётся отдельной операцией `evaluate`.
- Изменение `learning.mjs` и `bench-design-search.mjs` меняет runtime fingerprint; начатая оценка потребует повторного запуска (automation на паузе).
- Пункты S7 1–3 (траектории, обучение порядка, разбиение по семействам при обучении) в этом срезе не выполнялись.

## Предлагаемое подключение в `agent.mjs` (не изменён)

- В таблицу lazy-модулей: `compare: lazy('./search-compare.mjs')`.
- Маршрут: `if(command==='compare') return mod.compare().searchCompareCommand(rest);` и добавить `searchCompareHelp` в help.
- Запуск сравнения (длительная PoB-работа под общей блокировкой): `compare run --out <dir> [--budget N] [--variants file.json]`, вызывающий `compareDesignSearch` из `bench-design-search.mjs` внутри `operation-lock`, по аналогии с другими ограниченными заданиями.
- `learning history` и `learning rollback --to` уже доступны через существующий маршрут `learning`.
