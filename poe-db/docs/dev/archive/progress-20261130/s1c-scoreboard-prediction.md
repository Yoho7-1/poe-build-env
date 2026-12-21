# S1c: прогноз табло до прогона

Код: 4fb574b поверх s1b (перезапись групп seed только при нужде, резерв финала seed 4, минимум seed 11; цвета гнёзд не ограничивают камни). Сравнение — `scoreboard compare scoreboard-s1-20261126 scoreboard-s1c-20261126` (база без регрессий) и `s1b → s1c`.

- guardian: снова выбирается seed source-2 с метриками (boss ~288k) → регрессия s1→s1b уходит.
- occultist: seed без перезаписи → boss ~951k, как в s1.
- fireball: −5% s1b, вероятно, остаётся (не исправлялось).
- deadeye: остаётся валидным.
- Цвета: часть seed с `socket_recolour_required`/`links_or_colours_mismatch` по цветам перестаёт давать unknown/fail — больше прошедших seed-прототипов, но не обязательно новые валидные задачи.
- Минимум seed 11: несколько seed с долей 9–10 станут not_evaluated (champion, saboteur).
- champion, hiero, saboteur: остаются без билда (мана при честной частоте, F7).

Итог: **7/10 валидных, independent 3/6; против s1 — без регрессий, кроме возможного fireball −5%.** Опровержение: регрессия guardian или occultist против s1 остаётся.

## Результат (`scoreboard-s1c-20261126`)

**7/10 валидных, independent 3/6 — прогноз подтверждён.** `compare s1→s1c`: единственная регрессия — fireball boss DPS 564k < 597k (−5%); guardian (288k) и occultist (951k) вернулись к s1; improved — jugg, slayer, deadeye (новый валидный). `s1b→s1c`: occultist improved, остальное unchanged/inconclusive.

Fireball −5% разобран: в s1 scratch-прототип был с дефицитом маны (−28.4/с, отклонён), валидный результат 597k дала доводка поверх него; в s1c ремонт маны добавил Clarity (+56.5/с), прототип валиден, доводка поверх него — 564k. Это цена реального решения маны, не дефект поиска; запас +56.5/с больше нужного — кандидат на более дешёвый ремонт (E4).

Осталось без билда: hiero (мана −13/с после ремонта, mandatory max hit), champion (Boneshatter: мана −40.9/с, Int для Anger), saboteur (F7 + мана). Цель S1 (≥8/10, independent ≥4/6) не достигнута.
