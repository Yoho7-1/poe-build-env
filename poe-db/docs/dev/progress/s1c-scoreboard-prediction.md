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
