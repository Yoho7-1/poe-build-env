# S1: почему мана scratch-прототипов уходит в дефицит после ремонта

Дата: 2026-11-26. Задачи табло: `deadeye-barrage`, `hiero-holy-flame-totem` (scratch-прототип, `prototypes[0]`).
Данные: `research/lab/benchmarks/scoreboard-{fix2,s1}-20261126/.../generation/report.json`, сохранённые XML, кэш `poe-db/cache/calculations`.

## Вывод

Мана не «ломается» ни одним шагом генератора. Генератор с самого начала меряет sustain по **урезанному** выводу PoB,
а финальный вердикт выносится по **полному**. Скачок происходит в `finishPrototype` на `verifyStateExport`
(`design-generate.mjs`, строка `final=exported.run`): replay идёт с `full:true`, и `final` подменяется полным выводом.

Механизм:
- `runPob` без `full` (так работают все прогоны генератора, а также `runBatch` → `batch()` и `ctx.batch`) оставляет только
  `selectedStats` из `pob.mjs`. В этом списке нет `TotemPlacementSpeed`, `TrapThrowingSpeed`, `MineLayingSpeed` и `Repeats`.
- `pobUseRate` (`analysis-core.mjs`) берёт частоту использования сначала из этих полей. Если их нет, он откатывается на `Speed`.
  Тогда `cost_per_s = ManaPerSecondCost × min(1, 2/Speed)`, и стоимость занижается в `Speed / реальная частота` раз.
- Поэтому `sustainOf` в `repairManaFromCorpus`, `manaFallback` (все три вызова), в защитах kit-слоёв и в `decideLayer`
  видит sustain ≥ 0, и ремонт молча выходит (`!(sustainOf(final) < 0)` → return). Отсюда нет шагов `mana_aura`/`drop_support`,
  нет `mana_unresolved` и нет `conditions`. А `summarise` считает по полному выводу, и получается `mana_not_sustained`.

## Доказательства (`pob run` на сохранённых XML, сценарий sustained, оба вызова из кэша)

| прототип | вывод | sustain | pobUseRate | откуда частота |
|---|---|---|---|---|
| hiero (Holy Flame Totem) | урезанный | **+42.4** | 7.40 | `Speed` (fallback) |
| hiero | full | **−47.7** | 4.97 | `TotemPlacementSpeed` |
| deadeye (Barrage + Locus Mine) | урезанный | **+2.1** | 5.75 | `Speed` (fallback) |
| deadeye | full | **−17.9** | 1.92 | `MineLayingSpeed` (Locus Mine) |

`ManaPerSecondCost` (680.4 / 30.7) и регенерация (226.3 / 12.8) в обоих режимах совпадают. Отличается только частота.
`verifyStateExport` не видит разницы (`differences: []`), потому что эти поля не входят в сравнение replay.

Трасса hiero по кэшу (прогон fix2, 13:38; s1 взял те же расчёты из кэша, поэтому числа совпадают):

| шаг | sustain в отчёте (урезанный) | sustain по полному выводу того же расчёта |
|---|---|---|
| до ремонта (`mana_corpus` sustain_before) | −138.2 | −228.3 |
| r1: Clarity вместо Anger | −72.2 | −162.3 |
| r2: kit regen (Ring 1, Ring 2, Weapon 1) | **+3.2** | −86.9 |
| attributes (новый kit, regen и на Amulet) | ≥0, шага нет | −47.7 |
| kit-слои, anoint Intuition, keystones | ≥0 | −47.7 (keystone-пробы −15.8/−12.9, не взяты) |
| перепаковка сокетов (`physicalSocketPlans`) | ≥0 | −47.7 (без изменений) |
| `verifyStateExport` (full) → `summarise` | −47.7 | −47.7 |

Проверка арифметики: 45.7 − 680.4·2/7.4 = −138.2 (как в отчёте). Значит, ремонт считал частоту по `Speed`.
Перепаковка сокетов, joint search (не запускался: `joint_search: null`, бюджета < 15), kit-слои и keystones sustain
по полному выводу не меняют. Ни одна из этих гипотез не подтвердилась.
Нехватки бюджета `manaFallback` тоже нет: fallback выходит раньше, по условию sustain ≥ 0, а не по бюджету.
Для hiero бюджет при этом исчерпан полностью (89/89), для deadeye использовано 80 из 89.

Deadeye: ремонт маны не запускался вовсе (sustain по урезанному выводу ≥ 0 уже на первом финальном прогоне).
Промежуточную трассу deadeye по кэшу я не разбирал: финальные числа объясняются тем же механизмом полностью.

## Минимальное исправление

`poe-db/scripts/pob.mjs`: `selectedStats`. Добавить `'TotemPlacementSpeed','TrapThrowingSpeed','MineLayingSpeed','Repeats'`.
Это поля, которые читает `pobUseRate`. Одна строка, и правка лечит весь путь сразу: `runPob`, `runBatch`, ремонт, слои,
`search`, `analysis-*`.

Цена: хэш `pob.mjs` входит в `contract`, а значит и в ключ кэша (`cacheId`). Правка инвалидирует весь кэш расчётов
(~140k записей). Следующее табло пойдёт без кэша.
Альтернатива без инвалидации: передавать `full:true` во всех `runPob`/`runBatch` генератора (`design-generate.mjs`: `batch`,
`run1`, прямые `runPob`; `design-layers.mjs`: `run1`, `ctx.batch`). Ключ кэша от `full` не зависит, но правок больше.
К тому же `search.mjs` и `analysis-*` останутся с той же ошибкой.

Ожидаемое после правки (прогноз, не проверен): hiero корпусный ремонт увидит −86.9 после r2, сделает третий раунд
и затем `manaFallback`; deadeye впервые запустит `mana_corpus`. Будет ли табло валидным, зависит от того, найдут ли ремонты
реальные средства.

## Что не проверено

- Что `runBatch` фильтрует вывод тем же `selectedStats`. Это следует из `full=false` по умолчанию и из совпадения −138.2,
  код воркера я не читал.
- Пошаговая трасса deadeye по кэшу.
- Какие ещё задачи табло (тотемы, ловушки, мины, `Repeats` > 1) затронуты тем же образом. Seed-прототипы проходят через тот же
  `runPob` и, вероятно, тоже.
- Исправление не применялось и не прогонялось (по условию задачи: только чтение).
