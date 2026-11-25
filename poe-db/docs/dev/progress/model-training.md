# Model training — 26.11.2026

## Наблюдение до завершения

Код заморожен после `8e965f5`; HEAD при начале наблюдения `b1c72ca`, рабочее дерево чистое. Действующий фоновый `research/lab/mt/pipeline.sh` не изменён и не перезапущен. Абляции продолжаются, новые JSON появляются в `research/lab/corpus/ablation`; отсутствие новой строки pipeline.log во время ожидания нормально.

Исходная активная модель: `b5b35fd34d122cc399252856` (135 builds). Корпус: 730 cards, 688 eligible, 676 families, 41 held-out. Это объём данных, не свидетельство улучшения модели. UI automation enabled, pending 0, active runs 0 на начале наблюдения.

Проверка скрипта: ожидание первой абляции → resumable ablate-all → corpus learn → baseline → candidate → evaluate. Baseline сохраняет существующий active; candidate фиксирует модель и provenance после данных. Скрипт не прекращает следующие шаги при ненулевом exit code; строка done сама по себе не доказывает успешную evaluation. Проверять каждый *.out и сохранённый отчёт. Скрипт не активирует кандидата.

Политика `learning.mjs` schema 3: без регрессии accuracy, macro_f1 и каждой kind с n >= 10; полный нейтральный generator comparison и quality proof обязательны. Принятие только `learning accept <candidate> --expected <active>` после accepted; guard дополнительно сверяет код, runtime/data и checksum модели. До этого исходники и базы не менять. При rejected/unchanged/insufficient_data сохранить прежнюю модель. Повтор evaluation ради результата не запускать.

## Итог

Ожидается фактическое завершение pipeline. Вердикт и новый candidate ID пока неизвестны. Старые rejected UI runs к новому циклу не относятся.

По просьбе пользователя ожидание перенесено в фон: `research/lab/mt/watch.mjs`, отдельный скрытый процесс, без запуска обучения/PoB. Состояние — `watch-status.json`, журнал — `watch.log`, итог — `result.md` в том же каталоге. Наблюдатель проверяет exit codes всех этапов, совпадение candidate/baseline и сохранённую evaluation; только для accepted вызывает штатный accept с expected active. При ошибке сохраняет needs_attention, исходную модель сам не откатывает и freeze не снимает. Он не исправляет S8 и не правит исходники. Проверен node --check и фактическое начало наблюдения. Дальнейшая сессия сначала читает watch-status/result и фактический active, затем выбирает безопасную границу исходных правок.
