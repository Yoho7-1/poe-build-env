# S1: прогноз табло до прогона (записан до `scoreboard run`)

Код: коммиты dbb4e08, 355dae7, ead3159 поверх fix2 (060a957 + документы). Политика табло та же (160 + 24 + 30). Сравнение — `scoreboard compare scoreboard-fix2-20261126 scoreboard-s1-20261126`.

Изменения, влияющие на выдачу: ремонт маны (запасной путь с минимумом 8 расчётов, повтор после атрибутов и kit-слоёв, слой, ломающий ману, не берётся; для seed — снятие supports), ограничение отбора 35% (только open skill), авторские нераспознанные строки как дельта, сокеты seed по физическим сокетам и обрезка ручных камней 1/0, scratch не строит навыки без внешнего источника, triples выключены.

## Прогноз по задачам (fix2 → ожидание)

| Задача | Ярус | fix2 | Прогноз | Почему |
|---|---|---|---|---|
| jugg-ground-slam | validation | valid | valid | мана была в плюсе; seed теперь может пройти по дельте модов |
| necro-srs | validation | valid | valid | без изменений пути scratch |
| slayer-cyclone | independent | valid | valid | то же |
| guardian-skeletons | independent | valid | valid | то же |
| elem-fireball | validation | нет | valid (вероятно) | −28/с появлялся после ремонта; запасной ремонт после kit-слоёв (Clarity ещё не стоит) |
| deadeye-barrage | validation | нет | valid (вероятно) | −18/с, тот же механизм |
| hiero-holy-flame-totem | independent | нет | valid (возможно) | +3.2 → −47.7 после атрибутов; повторная проверка маны; риск: max hit ≥5000 |
| occultist-essence-drain | independent | нет | valid (возможно) | −27/с при уже стоящей Clarity; запасной путь получал 0 расчётов, теперь снятие supports |
| saboteur-explosive-trap | independent | нет | нет | F7 остаётся отказом (rares без котировок, оценка выше бюджета) |
| champion-open-skill | independent | нет | неясно | Blade Blast scratch пропущен, seed получают бюджет; Boneshatter scratch: Int для Anger и мана |

Итог: ожидаю **6–8 из 10 валидных, наиболее вероятно 7; independent 4–5 из 6** (цель S1: ≥8/10, independent ≥4/6). Регрессия ожидается только в DPS у прототипов, где ремонт маны снимает support (честная плата за ману, не регрессия поиска). Seed: ожидаю хотя бы один прошедший seed-прототип во всём прогоне (в fix2 — ни одного).

Опровержение: ≤4/10 валидных или потеря любой из четырёх валидных задач fix2 — тогда разбирать по `generation/report.json`, не повторять прогон.

## Результат (`scoreboard-s1-20261126`, записан после прогона)

**6/10 валидных** (fix2: 4/10), independent **3/6** (fix2: 2/6 — slayer, guardian; добавился occultist). `compare fix2→s1`: регрессий нет; improved — jugg (boss DPS/EHP/max hit), fireball (новый валидный), occultist (новый валидный); inconclusive 5/10 → общий вердикт `inconclusive` (порог 0.25). Медиана boss DPS 26.6k → 209.8k (состав валидных изменился, не сравнивать напрямую).

Прогноз: валидных — на нижней границе (6 при «6–8, вероятно 7»); independent — **не подтверждён** (3 при «4–5»). Seed: впервые прошёл seed-прототип (guardian source-2), прогноз «хотя бы один» подтверждён.

Не сработало и почему:
- deadeye (−17.9/с), hiero (−47.7/с): запасной ремонт маны после атрибутов и kit-слоёв не оставил шагов — дефицит появляется позже или ремонту не хватило бюджета; диагностика — отдельная сессия (`progress/s1-mana-after-repair.md`).
- champion: Boneshatter scratch **прошёл** генерацию, но `no_progress_limit` остановил поиск на 131/160 (passed без boss DPS не считался прогрессом, seed ниже минимума — считались) → workflow без прототипа. Исправлено после прогона (`architectureProgress`, хвост scratch 5 расчётов).
- saboteur: F7 (решение пользователя) и мана −73.6/с.
- seed: оставшиеся отказы — сокеты (`too many gems in slot`, `links_or_colours_mismatch`) и `item_structural_failure`; отдельная сессия.
