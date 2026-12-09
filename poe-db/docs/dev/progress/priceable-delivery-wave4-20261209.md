# Волна 4, пакет O: генератор выдаёт доступные и оцениваемые предметы (09.12.2026)

План — P2 в `SYSTEM-ROADMAP.md`. Прогноз записан до кода и замера: private `research/lab/wave4-20261209/O-forecast.json`. Commit не делался, git index не трогался. Gates и знаменатель табло не менялись; unknown не становится pass.

Статус: готово — код, целевые тесты, контрольный замер.

## Диагноз

- elem-fireball source-2 seed (приёмка 3b): `Belt Abyssal Socket 1` — rare abyss jewel со строкой `10 to 13 Added Spell Chaos Damage while holding a Shield` (`legacy_explicit_range:WeaponClassChaosDamage`). `legalizeItemText` чинил только implicits. Пул ремонта был пуст: rare neighbours — `unmatched_explicit_lines`, uniques — `Unknown slot Belt Abyssal Socket 1`. Итог ремонта — `no_moves:item_unavailable_in_league`.
- В частичном табло пакета L (sb-l1) jewel оказался в неактивном наборе и был удалён `legalizeInactiveItemSets`, поэтому source-2 прошёл. Если jewel активен, проблема остаётся.

## Что сделано

### 1. Недоступные (`unavailable_in_league`) и `fail` предметы

- **`rare-replacement.mjs`, `legalizeItemText`:** `legacy_explicit_range:<group>` переписывается в тир 3.30 той же группы аффиксов. Условия: тот же шаблон строки и required level тира ≤ ilvl. Выбирается самый сильный тир, у которого все значения **не выше авторских** (легализация не добавляет силы). Если такого нет — ближайший тир. Затем предмет оценивается заново. Ход `explicit_to_3_30_tier` (`explicitTierRewrite`).
  - Jewel elem source-2: `10 to 13` → `7 to 13 Added Spell Chaos Damage while holding a Shield` (T2 `AbyssSpellAddedChaosDamageWhileHoldingAShieldJewel2`). Легальность после правки — `pass`.
  - Эффект в генераторе: seed легализуется на этапе seed (`legalizeBuildItems`, 0 расчётов PoB), до любых проб. Поэтому seed больше не отклоняется по `item_unavailable_in_league`. В неактивных наборах правка применяется на месте (`legalized_in_place`), как для implicit.
- **`slotCandidates`:** запасной кандидат `explicit_line_drop`, если строку не удалось переписать: недоступные explicit-строки снимаются, предмет оценивается заново (`dropUnavailableExplicits`, `dropLimit` 1). Слабее, но пул слота больше не пуст.
- **`fail` (rare, который не может существовать):** `generatorItemLegality` теперь отдаёт `failed` и `structural`. `triageSeed` считает `export_not_verified:item_structural_failure` ремонтируемым, только если **каждый** структурно отказавший предмет — это legality `fail` известного слота. Тогда эти слоты становятся синтетическими отказами `item_legality_fail` с ходом `item_slot_replacement`. Любой другой структурный отказ по-прежнему блокирует ремонт.
- **Настоящие `unknown` в выданном прототипе** (`proposeRareReplacements`, фаза 1b):
  - Цель — author rares seed с легальностью `unknown`, только вне бюджетного режима.
  - Кандидаты — только legality `pass` или unique. Первыми идут предложения с подтверждаемой ценой.
  - Замена применяется, только если она прошла тот же `gateVerdict` и потеря урона и EHP не больше порога (по умолчанию 10 %).
  - Лимит — `unknown_calcs` (по умолчанию 2). Он выделяется только при `budget.left() − RARE_REPLACEMENT_RESERVE − 2·unavailable ≥ 1`, поэтому резерв финала (8) не трогается.
  - Kit генератора легален по построению и не затрагивается. Отключение: `request.rare_replacement.unknown = false` (нужна проводка валидатора, см. ниже).

### 2. Tie-break по классу цены

- **`rare-replacement.mjs`, `priceTieBreak`** (чистая функция):
  - Варианты в пределах порога от самого сильного (метрика приоритета и EHP, относительно; по умолчанию 10 %) сравниваются по числу подтверждённых позиций. Подтверждённые классы ledger: `exact`, `market_snapshot_confirmed`, `craft_upper_bound_confirmed`, `rule_confirmed`.
  - При равном числе остаётся самый сильный. Unknown (null) никогда не выигрывает у известного числа.
  - Вызывающий передаёт только варианты, прошедшие gates.
- **`design-generate.mjs`, `priceTieBreakReport`:**
  - Tie-break считается по прошедшим прототипам. Выбранный ставится в голову `front`, если он член фронта; доминируемый не продвигается.
  - Отчёт: `report.price_tie_break` — `strongest`, `chosen`, `strength_cost.{<metric>_pct, ehp_pct}`, `positions` по прототипам.
  - Параметры: `request.price_tie_break = { enabled, threshold }`. При `priority: cost` tie-break выключен.
- **Ремонт seed (`repairSeed`):** для item-кодов среди прошедших скрининг ходов действует тот же tie-break. Подтверждаемой считается unique с poe.ninja (`market_reference`) или полная оценка крафта. В `chosen[]` видны `value`, `strongest_value` и `price_tie_break`.

### 3. Видимая цена замены

- `seed_repair.result.strength_cost` — `{metric, <metric>_pct, ehp_pct}` относительно отклонённого seed.
- `rare_replacement.slots[].strength_cost` — `{damage_pct, ehp_pct, price_confirmed}` выбранного предложения.
- Кандидаты unknown-слота сверх порога помечены `over_threshold`.
- `report.price_tie_break.strength_cost` — цена выбора прототипа.

Инвариант пакета L не тронут: `reserveLedger` и распределение долей не менялись (тест `design-seed-repair.test.mjs` зелёный).

## Тесты

`node --check`: `rare-replacement.mjs`, `design-seed-repair.mjs`, `design-generate.mjs`.

Из `poe-db`:
- `node --test test/priceable-delivery.test.mjs test/rare-replacement.test.mjs test/design-seed-repair.test.mjs` — **26/26**. Новый файл `priceable-delivery.test.mjs` (8 тестов): тир jewel, drop-кандидат и непустой пул abyss-слота, правка на месте в неактивном наборе, `fail` → ремонтируемый, tie-break (порог, EHP, unknown, параметр), классы ledger, отчёт генератора, unknown-слот в пределах и сверх порога.
- `design-integrity`, `native-seed-action`, `author-action-identity`, `design-kit` — 17/17; `item-legality` — 15/15; `architecture-repair`, `design-layers`, `design-masteries`, `search-delivery` — 22/22.

Полный `node --test` и smoke-табло не запускались (координатор).

## Контрольный замер

`design generate` из корня проекта с параметрами этапа generation табло: 160 расчётов, limit 3, screen 6, seed both, `--no-lab`. Запросы взяты из sb-l1 (без `robustness`). Вывод — private `research/lab/wave4-20261209/O-gen-{elem-fireball,necro-srs}/`. Время 741 с и 1878 с: PoB host был общим с сессиями M и N; в sb-l1 на 3 задачи ушло 2 мин.

| Прогноз | Факт |
|---|---|
| elem source-2 без `item_unavailable_in_league`, p 0.75 | **да**. Jewel `legalized_in_place` (`10 to 13` → `7 to 13`, T2), legality source-2 `pass 6 / unknown 3` (в sb-l1 — `pass 5`, jewel удалён) |
| elem valid, p 0.85 | **да**: scratch 331 206 и source-2 passed, front из 2 |
| elem source-2 Boss DPS / sb-l1 0.9–1.05, p 0.7 | **мимо: 1.29** (596 472 против 461 019; supports те же, доля 23/22). Гипотеза, не проверена: в sb-l1 jewel выпадал из сборки, теперь он остаётся с легальной строкой |
| necro без регрессии, p 0.85 | **да**: тот же итог, что в sb-l1 (source-3 passed 93 482; seed и source-2 — `no_passing_move:es_cost_not_sustained`) |
| ≤ 250 расчётов, расход ±5 %, p 0.8 | **да**: 150 и 156 из 160 — как в sb-l1 |
| голова front не меняется, p 0.65 | **да**. elem: `no_option_within_threshold` (scratch на 44 % слабее), подтверждено 15/24 против 29/40. necro: один прошедший |
| unknown заменено 0–1, p 0.6 | **0, но фаза не запускалась**: доли seeds исчерпаны (22/23, 21/22), а условие «≥ 1 расчёт сверх резерва 8» не выполнялось ни разу. Без новой доли фаза на табло неактивна |
| тесты зелёные, p 0.95 | **да** |

Вывод:
- Блокер `fail`/`unavailable` для abyss jewel снят без расходов PoB.
- Tie-break и цена выбора видны в отчёте, но выбор не меняют, пока нет проводки в `prototypeHandoff` и контекста рынка (M).
- Замена unknown-предметов при текущих долях не получает расчётов. Чтобы она работала, нужен явный резерв (решение координатора с проверкой инварианта долей, см. пакет L), а не «остаток».

## Проводка от пакета M (выполнена здесь)

По просьбе координатора в оба вызова `quoteKit(...)` в `design-generate.mjs` (~1480 и ~1548) добавлен `craft:false`. Генератор не симулирует крафт rare и флаконов для каждого прототипа; полный ledger с крафтом пересчитывает `design-workflow.mjs` для выданного прототипа (пакет M). Оба контрольных generate стартовали **до** этой правки, поэтому замер её не включает.

## Запросы на проводку

1. **`design-workflow.mjs`, `prototypeHandoff`** — без этой правки tie-break не влияет на выданный прототип табло (handoff сортирует только по метрике). После `pool.sort(...)`:
   ```js
   import {priceTieBreak,confirmedPositions,TIE_BREAK_DEFAULTS} from './rare-replacement.mjs';
   // ...
   const tie=request.price_tie_break??{};
   if(priority!=='cost'&&tie.enabled!==false&&pool.length>1){
    const tb=priceTieBreak(pool,{metric:priority,threshold:tie.threshold??TIE_BREAK_DEFAULTS.threshold,valueOf:r=>r.metrics?.[priority]??null,ehpOf:r=>r.metrics?.ehp??null,confirmedOf:r=>confirmedPositions(r.ledger??r.budget?.complete_kit)?.confirmed??null});
    return {...tb.order[0],price_tie_break:tb.record};
   }
   return pool[0]??null;
   ```
   и `report.price_tie_break=candidate.price_tie_break??null` рядом с `report.metrics=candidate.metrics`.
2. **`design-blueprint.mjs`, `validateRareReplacement`:** разрешить `unknown` (boolean) и `unknown_calcs` (integer 0..8). Сейчас `{unknown:false}` отклоняется как неизвестное поле. Опционально — проверка `request.price_tie_break = { enabled?: boolean, threshold?: 0..0.5 }` (сейчас верхний уровень пропускается без проверки).
3. **Табло (`scoreboard*.mjs`):** вывести `generation.price_tie_break.strength_cost` и `applied` в сводку задачи — пункт P2 «отчёт табло показывает, сколько силы стоило подтверждение цены».

## Открытые вопросы

- Уникальные jewels для abyss-слотов: `generateUniqueCandidates` не знает слотов `… Abyssal Socket N` (`Unknown slot`). Пул слота — легализация и drop строки; uniques для abyss — отдельная правка в `analysis-candidates.mjs` (не мой файл).
- Без контекста рынка в ledger (пакет M) подтверждённые позиции на этапе generation — в основном гемы (`rule_confirmed`), у прототипов они почти равны. Tie-break станет заметен после M.
