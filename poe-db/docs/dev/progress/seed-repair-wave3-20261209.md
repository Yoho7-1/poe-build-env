# Волна 3, пакет I — ограниченный ремонт отклонённых seeds, 09.12.2026

Генератор отклонял сильный corpus seed по одной исправимой причине и выдавал fallback, который в разы слабее. Теперь перед novelty и финальной проверкой (`generate`, этап 3a) отклонённый seed пробует ограниченный ремонт. Gates не ослаблены: ремонтированный XML проходит тот же `finishPrototype` и те же этапы novelty, pricing и delivery, что любой прототип. Unknown не становится pass. Commit не делался. Табло не запускалось.

Прогноз записан до кода: private `research/lab/wave3-20261209/seed-repair-forecast.json`.

## Что сделано

- **Новый `scripts/design-seed-repair.mjs`** (чистые функции):
  - `triageSeed` разбирает коды отказа и выдаёт цели, блокеры и силу seed. Цели — коды из таблицы ходов. Блокеры — коды вне таблицы. `export_not_verified` разбирается: он блокирует, только если в нём есть отказ, который не покрывает ремонтируемый код (например, `item_structural_failure`). `delivery_gate_unconfirmed` считается производным кодом.
  - Порог: метрика приоритета seed (`boss_dps` по умолчанию, либо `ehp`/`weakest_max_hit`) должна быть не меньше `min_ratio` (2) × лучшего прошедшего прототипа. Если прошедших нет, порог — любая конечная метрика. Если метрика неизвестна — `metric_unknown`, ремонт не идёт.
  - `repairMoves` — таблица «причина → ходы» (`MOVE_TABLE`):

    | Код | Ходы |
    |---|---|
    | `item_unavailable_in_league` | замена предмета в слоте: пулы `rare-replacement` (легализованный предмет, соседи, unique с market reference) + новая смена базы |
    | `duplicate_enlighten` | убрать лишние Enlighten из группы, оставить старший |
    | `requirements_unmet` | понизить уровень utility-гема (16/10/1) или убрать его; требование предмета хода не имеет |
    | `mana_not_sustained`, `cannot_pay_cost` | заменить самый слабый support главной связки (по shadow-пробе) на Lifetap/Inspiration/Arcane Surge, если совместим; aura → Clarity на месте; уровень главного гема −4 |
    | `life_cost_not_sustained`, `es_cost_not_sustained` | заменить конвертер стоимости (Lifetap) на Inspiration/Arcane Surge; support → cost support (ES); уровень −4 |

    Supports главной связки только заменяются и никогда не удаляются: число supports сохраняется (правило `main_skill_supports_below_minimum`).
  - `screenVerdict`: после скрининга цель должна исчезнуть. Новых дефицитов ресурсов и новых неудовлетворённых требований быть не должно. Урон должен быть > 0. `mergeChanges` складывает ходы разных кодов; правка одного гема двумя ходами считается конфликтом. `repairReserve` задаёт резерв: `min(16, 10 %)` от `--generation-calcs`.
- **`rare-replacement.mjs`: `baseSwapCandidates`** — rare на базе, которую 3.30 не дропает (`base_not_released`: unique_only/legacy), переносится на выпущенную базу того же класса:
  - имплиситы заменяются имплиситами новой базы (ранги PoB по умолчанию);
  - базы перебираются от старшего drop level, дубли trade-legacy пропускаются;
  - каждый текст переоценивается заново: unavailable/fail отбрасывается, unknown остаётся unknown;
  - функция подключена в `slotCandidates` (`baseSwapLimit` 2), поэтому её получает и обычная `replaceUnavailableRares`.
- **`design-generate.mjs`**:
  - резерв `seedRepairCalcs` вычитается из бюджета jobs (`jobBudget`, проверка headroom);
  - этап 3a: отклонённые seeds сортируются по силе, до `max_seeds` (2) попыток, на каждый seed `per_seed_calcs` (12) из резерва и неизрасходованного остатка jobs. Финальный резерв не трогается;
  - экспортируемый `repairSeed`: на каждый ход 1 скрининг PoB (counted). Для каждого кода берётся лучший прошедший ход по метрике приоритета; следующий код проверяется поверх него;
  - затем `finishPrototype` с фиксированной долей 4 расчёта (save, export, boss, rare) и `joint_search: false`. Curse/architecture/rare-ремонты автора в этой доле не запускаются. Support-пробы попадают в `omitted_budget` (unknown, не gate);
  - результат — новый прототип `<seed>--repair` (origin `corpus_seed`, поле `seed_repair` с `repaired_from`). К нему применяются `hardFilters`, затем общие этапы. Исходный seed остаётся rejected с записью `seed_repair`;
  - отчёт: `prototypes[].seed_repair` (исходная причина, цели, блокеры, сила, шаги и скрининги с причинами, выбранные ходы, расход расчётов, итог: `passed` / `rejected_by_gates` / `no_moves:<код>` / `no_passing_move:<код>` / `omitted_budget` / `max_seeds` / `below_strength_threshold` / `unrepairable_codes`) и сводка `report.seed_repairs` (резерв, использовано, строки).
  - Отключение: `request.seed_repair = { enabled: false }`. Параметры: `min_ratio`, `max_seeds`, `per_seed_calcs`, `max_calcs`.

## Тесты

`node --check` для трёх скриптов. Из `poe-db` запускалось: `node --test test/design-seed-repair.test.mjs` (новый, 7/7), `test/rare-replacement.test.mjs` (10/10), `test/design-integrity.test.mjs test/native-seed-action.test.mjs test/author-action-identity.test.mjs` (15/15). Полный `node --test` не запускался.

## Офлайн-проверка на seeds волны 2 (без табло)

Драйвер (scratch) восстанавливает отклонённый seed из `tasks/<id>/generation/{report.json,blueprints}` и вызывает `repairSeed` напрямую. Бюджет — 12 расчётов на seed. Вывод: private `research/lab/wave3-20261209/seed-repair-check/`.

| Задача / seed | Причина | Выбранный ход | Итог gates (finishPrototype + hardFilters) | Boss DPS: seed → ремонт | Выдано в волне 2 | Расчётов |
|---|---|---|---|---|---|---|
| jugg `groundslam--juggernaut--seed` | `mana_not_sustained` −16.3/s | Pulverise → Lifetap | **pass**, mana +12.5/s | 7 121 182 → **4 740 398** | 810 548 | 8 |
| deadeye `barrage--deadeye--seed` | `duplicate_enlighten` (Weapon 1 Swap) | убраны 2 лишних Enlighten | **pass** | 8 107 994 → **8 107 994** | 31 443 | 5 |
| deadeye `…--source-2--seed` | `item_unavailable_in_league` Ornate Quiver | rare → Primal Arrow Quiver (смена базы, legality pass) | **pass** | 2 196 398 → **1 882 788** | — | 7 |

- Jugg: скрининги — Lifetap pass; Inspiration −1.9/s (fail); Clarity вместо Flesh and Stone даёт `cannot_pay` (fail); Clarity вместо Pride pass, но слабее. Первая версия не предлагала Lifetap, потому что он есть в другой группе. Исправлено: проверка «уже есть» смотрит только главную связку.
- Deadeye: после ремонта 8.1M seed source-2 правильно отсекается порогом (2.2M < 2 × 8.1M), расчёты не тратятся. Отдельный прогон source-2 при лучшем 31k: Artillery 1.53M (screen), Primal 1.56M, Spinehail 1.44M — все pass, выбран Primal.
- Цифры — условный расчёт PoB на конфигурации seed. Финальные этапы (delivery gate, budget, novelty) в драйвере не запускались. Они идут в `generate`, см. ниже.

**Контрольный `generate` на jugg** (параметры этапа generation табло: 160 расчётов, limit 3, screen 6, seed both, lab off). Вывод: private `research/lab/wave3-20261209/seed-repair-check/gen-jugg/`.
- `status: done`, 158/160 расчётов, 87 с. `seed_repairs`: резерв 16, использовано 9.
- `groundslam--juggernaut--seed--repair` прошёл все этапы, включая delivery gate: **passed**, 4 740 398 Boss DPS. Это в 5.8 раза больше лучшего seed волны 2 (810 548). Прототип вошёл в Pareto front.
- Доли jobs из-за резерва уменьшились: scratch 89 → 80, seeds 23 → 20/21/11. Метрики остальных прототипов почти не изменились (scratch 111 860 → 112 107).
- Один раз было предупреждение: «persistent PoB host failed … файл используется другим процессом» (общий PoB host с параллельными сессиями). Расчёт перешёл на отдельный процесс, результат не пострадал.

## Прогноз против факта

| Пункт | Прогноз | Факт | Совпал |
|---|---|---|---|
| deadeye ремонт проходит | да, p 0.6 | да (оба seed) | да |
| deadeye Boss DPS | 1.0–8.1M, точка 2.0M | 8.1M (seed), 1.88M (source-2) | в диапазоне; точка ниже, потому что сработал Enlighten-ход на 8.1M |
| jugg ремонт проходит | да, p 0.6 | да | да |
| jugg Boss DPS | 3.5–7.1M, точка 5.5M | 4.74M | в диапазоне |
| jugg лучший ход | aura → Clarity | Pulverise → Lifetap (Clarity/Pride второй) | нет |
| расчётов на задачу | 6–16 | 5–8 | да |

## Запросы на проводку

Нет: правки только в своих файлах (`design-generate.mjs`, `rare-replacement.mjs`, `design-seed-repair.mjs`, новый тест). `pob-worker.lua` не менялся.

## Открытые вопросы координатору

1. Резерв 16 из 160 уменьшает долю jobs, поэтому на табло scratch и seeds получат немного меньше расчётов. Возможны сдвиги в задачах без ремонта. Проверить на следующем табло.
2. «Самый слабый support» берётся из shadow-пробы выданного seed. На jugg это Pulverise, и замена стоит −33 % Boss DPS. Перебор нескольких кандидатов на замену стоит расчётов; сейчас кандидат один.
3. elem (`mechanic_ci_life_recovery`, `item_structural_failure`) и требование предмета (Svalinn) — блокеры без ходов, отчёт их показывает.
4. necro и saboteur проверены офлайн, ремонт не удался, причина в отчёте:
   - necro (ES cost −228.8/s): `no_passing_move:es_cost_not_sustained`, 3 расчёта. Multistrike → Inspiration/Arcane Surge и SRS 20→16 оставляют ES deficit. Источник ES cost (вероятно, Eldritch Battery или предмет) ходами не покрыт;
   - saboteur (life cost −459.9/s, Lifetap в главной связке): `no_passing_move:life_cost_not_sustained`, 2 расчёта. Lifetap → Inspiration даёт `cannot_pay` (вся мана зарезервирована); уровень 20→16 не снимает deficit. Нужен ход «снять резерв ауры + убрать Lifetap» — составной ход, сейчас его нет.
