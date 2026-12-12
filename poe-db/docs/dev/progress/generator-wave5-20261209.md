# Волна 5, пакет G: генератор-остаток (09.12.2026)

План — пакет G фазы A в `SYSTEM-ROADMAP.md` (редакция 3). Прогноз записан до кода: private `research/lab/wave5-20261209/G-forecast.json`. Commit не делался, git index не трогался.

Статус: **в работе** — диагноз и прогноз готовы, код ждёт разморозки.

## Диагноз (до кода)

1. **Замена unknown-предметов не получает расчётов.** `evaluateSeeded` передаёт в `finishPrototype` хвост `SEED_FINISH_CALCS = 4` (плюс остаток). `replaceUnavailableRares` требует `budget.left() − RARE_REPLACEMENT_RESERVE (8) − 2·unavailable ≥ 1`. Поэтому у seed фаза 1b никогда не запускается.
2. **Uniques для abyss-слотов.** `normalizeSlot('Belt Abyssal Socket 1')` бросает `Unknown slot`. В каталоге 3.30 есть 9 уникальных `Abyss Jewel`, все `source_asserted_obtainable`.
3. **Item Rarity.** Ни один шаблон генератора не пишет «increased Rarity of Items found». Строка приходит из author-предметов корпуса (формулировка 3.29). В каталоге 3.30 стат `base_item_found_rarity_+%` пишется «+#% to Item Rarity» (`ItemFoundRarityIncrease*`, `ItemFoundRarityIncreasePrefix*`); старый шаблон не выдаёт ни один мод предметов. `legalizeItemText` работает только с `unavailable_in_league`, поэтому 4 rare волны 2 (legality `unknown`) не переписываются.
4. **`design-acquisition.mjs`.** Цель пишется в шкале `base_ilvl`, перевод делает `craft-estimate`. Essence-only мод даёт `not_in_base_pool` → `structural unknown`, операции эссенции нет.

## Подготовка во время заморозки

- Прогноз: private `research/lab/wave5-20261209/G-forecast.json`.
- Черновик тестов (перенесу в `poe-db/test/generator-wave5.test.mjs` после разморозки): private `research/lab/wave5-20261209/G-tests-draft/`.
- Офлайн-замер без PoB и generate: `research/lab/wave5-20261209/G-measure.mjs <табло> <out.json>` — rare сохранённых прототипов → формулировка, acquisition, перевод шкалы.
  - До правок, табло волны 2: 89 rare; 4 со старой Item Rarity, все `unmatched_explicit_lines`; structural `pass 77 / unknown 12`; перевод шкалы в `craft-estimate` у 31 строки; операций эссенции 0; `not_in_base_pool` у 6. Файл: `G-measure-before-w2.json`.

## План правок (после разморозки)

1. **Резерв замены unknown.** `design-seed-repair.mjs`: `unknownReplacementReserve(total, seedJobs, options)` — по умолчанию 2 расчёта на seed job, не больше 6 и 4 % бюджета jobs. Резерв = 0 в бюджетном режиме, без seed jobs и при `rare_replacement.unknown = false`.
   - `design-generate.mjs`: пул держится вне `jobBudget`, как резерв ремонта seeds. Scratch jobs оплачивают оба резерва через `reserveLedger(seedRepair + unknown)`, поэтому доли seeds не меняются.
   - Пул передаётся в финиш seed (и в финиш отремонтированного seed). Метр доли job не считает расчёты пула.
   - `rare-replacement.mjs` (`unknownSeparate`): расчёты unknown считаются отдельно от лимита хвоста; `evaluate(changes, {reason})` списывает их с пула.
2. **Abyss.** `analysis-candidates.mjs`: `normalizeSlot` понимает `<Slot> Abyssal Socket N`; `slotItemClasses` → `['Abyss Jewel']`. Ключи `slotClasses` не трогаю: `design-optimize` перебирает их.
3. **Item Rarity.** `rare-replacement.mjs`: `modernizeWording` — перевод формулировки 3.29 → 3.30, проверенный по каталогу (стат `base_item_found_rarity_+%`, старый шаблон отсутствует в модах предметов). Применяется к любому rare в `legalizeItemText`, `legalizeBuildItems` и неактивных наборах (на месте).
4. **Acquisition.** Цель `min_tier` — на лестнице ilvl 100 (N1). Essence-only мод известной эссенции класса → `{op:'essence', essence, mod, type, side, tier_equivalent}` + цель по essence-equivalent tier, причина `not_in_base_pool` снимается (N2).
