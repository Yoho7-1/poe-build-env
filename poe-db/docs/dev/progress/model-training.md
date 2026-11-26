# Model training — 26.11.2026

## Наблюдение до завершения

Код заморожен после `8e965f5`; HEAD при начале наблюдения `b1c72ca`, рабочее дерево чистое. Действующий фоновый `research/lab/mt/pipeline.sh` не изменён и не перезапущен. Абляции продолжаются, новые JSON появляются в `research/lab/corpus/ablation`; отсутствие новой строки pipeline.log во время ожидания нормально.

Исходная активная модель: `b5b35fd34d122cc399252856` (135 builds). Корпус: 730 cards, 688 eligible, 676 families, 41 held-out. Это объём данных, не свидетельство улучшения модели. UI automation enabled, pending 0, active runs 0 на начале наблюдения.

Проверка скрипта: ожидание первой абляции → resumable ablate-all → corpus learn → baseline → candidate → evaluate. Baseline сохраняет существующий active; candidate фиксирует модель и provenance после данных. Скрипт не прекращает следующие шаги при ненулевом exit code; строка done сама по себе не доказывает успешную evaluation. Проверять каждый *.out и сохранённый отчёт. Скрипт не активирует кандидата.

Политика `learning.mjs` schema 3: без регрессии accuracy, macro_f1 и каждой kind с n >= 10; полный нейтральный generator comparison и quality proof обязательны. Принятие только `learning accept <candidate> --expected <active>` после accepted; guard дополнительно сверяет код, runtime/data и checksum модели. До этого исходники и базы не менять. При rejected/unchanged/insufficient_data сохранить прежнюю модель. Повтор evaluation ради результата не запускать.

## Итог

Первый pipeline завершился техническим сбоем: кандидат `ff31152c9547bba15f7425d4` (682 builds, 51 665 components), evaluate rc=1: `Validation manifest overlaps training or its source changed`. Скрипт ошибочно записал done; watcher сохранил needs_attention. Старые rejected UI runs к этому циклу не относятся.

По просьбе пользователя ожидание перенесено в фон: `research/lab/mt/watch.mjs`, отдельный скрытый процесс, без запуска обучения/PoB. Состояние — `watch-status.json`, журнал — `watch.log`, итог — `result.md` в том же каталоге. Наблюдатель проверяет exit codes всех этапов, совпадение candidate/baseline и сохранённую evaluation; только для accepted вызывает штатный accept с expected active. При ошибке сохраняет needs_attention, исходную модель сам не откатывает и freeze не снимает. Он не исправляет S8 и не правит исходники. Проверен node --check и фактическое начало наблюдения. Дальнейшая сессия сначала читает watch-status/result и фактический active, затем выбирает безопасную границу исходных правок.

## Исправление split и повтор технически сорванной evaluation

26.11 пользователь явно поручил закончить обучение. На безопасной границе активных вычислений не было; сохранён UI snapshot `research/lab/ui/checks/training-repair-before.json`, automation временно выключен, pending пуст. Чужие staged patches не интегрировались.

Диагноз: 25 из 41 held-out карточек (25 семейств), включая 6 из 10 фиксированных validation builds, оказались в training inputs нового кандидата. В исходном active пересечений нет. Общий `addToCorpus` не проверял постоянные held-out reservations при последующем training import (в отличие от проверки training при импорте held-out и защит отдельных collectors). Это позволяло повторно импортировать held-out под training card без held_out marker. Точное действие импортировавшей сессии не восстанавливалось по истории чата. Hash/family/исходники доказывают саму утечку и пропуск общего guard.

Source change не было: все 41 XML совпадают с `identity.pob_sha256` после штатного `decodeBuild` (trim). Raw file hashes мигрированных XML отличаются из-за внешних пробельных символов. Старый manifest и evidence сохранены, ни один XML не подменён. Диагноз — `research/lab/mt/split-diagnosis.json`, канонические hashes и отсутствие пересечений после исправления — `research/lab/mt/repair-20261126/split-proof.json`.

Исправление: общий импорт защищает reservations; `readTrainingCards` исключает hash/family/held_out marker в learn и snapshot, provenance сохраняет reservations и исключения. Карточки и completed ablations остаются на диске для других целей. `learn --all` также не включает reservations. `learning evaluate` проверяет ВЕСЬ manifest, overlap и canonical hashes до любого truth calculation; прежние guards и acceptance policy сохранены. Исходный `validation-manifest-v2.json` не менялся: новый manifest не создавался, удобные замены не выбирались. Фиксированный validation повторно используется, это не untouched independent test.

Исправлены локальные `pipeline.sh` (ненулевой rc прекращает цикл, запрет перезаписи старого output directory) и watcher (нет жёсткого PID/active ID; terminal failure без активных вычислений снимает freeze). Исходные версии этих скриптов и логов сохранены в `repair-20261126/original`.

Перед truths сохранён `research/lab/mt/repair-20261126/protocol.json`: candidate `f462671f6d260767dc78dc43`, 657 builds / 49 678 components / 5 441 keys; исключены 25 пересекающихся карточек. Прогноз: дополнительные чистые данные могут улучшить покрытие, качество неизвестно; один исправленный evaluation без повторов ради acceptance. Policy schema 3 без изменений. Новый runtime fingerprint: `129e80bb0c17df298f4ee0673cf8fdc37805770a3ee34e7070d8d5f4a8fad4f3`.

Проверки до evaluation: node --check изменённых модулей и watcher/runner, bash -n pipeline.sh, два целевых теста pass (reserved exact/family aliases исключаются из snapshot с сохранением ablations; полный preflight отвергает поздний overlap/source change и принимает canonical XML). Полный suite/benchmark, новые массовые абляции, сеть и сбор корпуса не запускались.

## Окончательный результат — 26.11.2026, 02:29 МСК

Исправленная evaluation завершилась штатно: **rejected**, кандидат не активирован. Active остался `b5b35fd34d122cc399252856` (135 builds, 10 199 components). Политика не ослаблялась, повторов ради качества не было.

Validation: те же 10 builds, 145 компонентов, исключений 0; обе модели оценены по одинаковым truths. Это reused validation, не independent final test. Другие 31 held-out build в этом цикле не оценивались; их независимость от прежних исследований не утверждается.

| Метрика | Baseline | Candidate |
|---|---:|---:|
| Accuracy | 0.6896551724 | 0.6758620690 |
| Macro-F1 | 0.5284422595 | 0.5218321441 |
| config accuracy (n=28) | 0.500000 | 0.571429 |
| items accuracy (n=30) | 0.666667 | 0.600000 |
| supports accuracy (n=27) | 0.925926 | 0.888889 |
| skills accuracy (n=30) | 0.666667 | 0.633333 |
| tree accuracy (n=30) | 0.700000 | 0.700000 |

| Generator | Verdict | Boss DPS baseline → candidate | Расчёты baseline / candidate (лимит 400) |
|---|---|---:|---:|
| Juggernaut | same | 168498 → 168498 | 207 / 206 |
| Elementalist | regressed | 486654 → 467518 | 208 / 207 |
| Necromancer | improved | 34452 → 39762 | 282 / 279 |
| Deadeye | regressed | 34060 → 17675 | 263 / 262 |

У Necromancer также выросли EHP 16020 → 23572 и weakest max hit 6370 → 8572; это не компенсирует регрессии. У Deadeye обе версии имеют life 1, EHP 118, weakest max hit 37: результат ограниченного протокола не доказывает игровую пригодность и не является готовым билдом. Policy в этом цикле не менялась. Значения — условный PoB, не игровой тест. Рост данных не дал прошедшего acceptance улучшения.

Обязательный встроенный quality control: pass, все 5 проверок tree/masteries/items/links/jewels_clusters true, exit 0. Runtime fingerprint в конце совпал с протоколом. Проверены checksums обеих immutable model versions:

- Active model SHA-256: `e76a685978456000f0d44b16ad33ed91492e6e2d985a164d0f2d241c99e76356`.
- Candidate model SHA-256: `cb8881f9a15a2baf016a1946405b25543a6e3d810b1fbca010f80bc8fb5b0e59`.

Финальная безопасная граница: operation lease отсутствует, процессов evaluation/analysis/ablation/repair runner нет. `source_freeze:false`. UI automation восстановлен в исходный enabled=true, pending 0, active runs 0; снимок `research/lab/ui/checks/training-repair-after.json`. Чужие PoB hosts не завершались, личные билды и настройки не менялись. S8 и чужие staged patches в этот цикл не включались.

Доказательства: `research/lab/learning/evaluations/f462671f6d260767dc78dc43.json` (полный отчёт), `research/lab/mt/repair-20261126/protocol.json`, `summary.json`, `result.json`, `split-proof.json`, `progress.log`; общие `research/lab/mt/result.md` и `watch-status.json` отражают terminal rejected и снятый freeze. Исходные failed pipeline/evaluation и manifest сохранены. Следующий шаг — отдельный пакет интеграции проверенных аудитов/S8; этот цикл обучения закончен.


## Package31 — 2026-11-26: model/evidence audit

See progress/contextual-learning.md. New snapshots apply provenance/completeness/baseline eligibility; excluded raw reports preserved. Versioned contextual removal predictor, compatible dispatch, family-split offline study, canonical Unique/Anoint descriptors and main skill group field fixes implemented. Saved-data challengers did not beat legacy on classification/top-3; no activation, active b5b35fd34d122cc399252856 retained. Next: task-specific replacement/addition trajectory labels and mastery effect recovery; do not tune on consumed contextual31 final split or repeat mass ablations.
