# weakest_max_hit под модами карт: семантика, а не пропуск мода

Дата: 2026-11-25. Только диагностика, исходники не менялись.
Вход: `research/lab/designs/s6-robustness-s11-priced/report.json` (XML `research/lab/designs/s11-rare/priced/result/selected.xml`, T16, rare).
Пробы: `research/lab/designs/maxhit-probe-20261125/` (`probe.mjs` → `probe.json`, 7 расчётов; `probe-recovery.mjs` → `probe-recovery.json`, 3 расчёта). Прямой `runBatch` с изменениями из `buildEncounter`, тот же путь, что в `analyzeEncounter`. `engine_warnings` и `unparsed_custom_mods` пустые во всех 10 расчётах.

## Вывод

Метрика считается верно. Все пять модов применяются. `weakest_max_hit` равен `min` по типам из `<Type>MaximumHitTaken` (`defenceOf` в `analysis-encounter.mjs`, затем `scenarioMetrics` в `design-robustness.mjs` и `summarise` в `design-metrics.mjs`). Это значение на стороне игрока: запас пула, делённый на множитель получаемого урона игрока.
- Моды, которые меняют этот множитель, снижают max hit **своего** типа. Здесь ни один из них не опускает тип ниже Chaos 5701, поэтому минимум не меняется.
- Моды, которые усиливают противника (крит, урон), в PoB max hit не меняют. Они видны в `hits_to_die`, `totalEnemyDamage` и `TotalEHP`.

Profane снижает max hit, потому что Withered — дебафф на игроке: `ChaosBaseTakenHitMult` растёт с 1.05 до 2.0. Добавочный chaos-урон монстров здесь ни при чём.

Фикс `custom_mods` (`da17ca3`, HANDOFF §5) действует: проклятия карт приходят через `custom_mods` и меняют числа.

## Доказательства (clean → мод)

| мод | метод | что изменилось в PoB | max hit | почему min не изменился |
|---|---|---|---|---|
| deadliness | pob_map_affix `of Deadliness` | `EnemyCritChance` 5→25, `EnemyCritEffect` 1.01→1.19, `totalEnemyDamage` 1192→1394, `NumberOfDamagingHits` 8.86→7.11, EHP 11015→8840 | все без изменений | мод на стороне противника; в отчёте `vs_clean.hits_to_die_pct` −19.8 |
| vulnerability | translated, `custom_mods: You are cursed with Level 15 Vulnerability` | `PhysicalTakenHitMult` 0.62→0.78, hits 8.86→7.03, EHP −20.7% | Physical 7201→5836 | 5836 > Chaos 5701 |
| exposure | pob_map_affix `of Exposure` | max res −12: Fire 76→64, Cold/Lightning 75→63 | Fire 27288→18192, Cold/Lightning 26196→17700 | chaos −5 намного ниже своего максимума; у Chaos max hit 5701 |
| elemental-weakness | translated, `custom_mods: ...Level 15 Elemental Weakness` | `*ResistTotal` −26 (Fire 107→81, Cold 158→132, Lightning 99→73); overcap поглощает Fire и Cold | Lightning 26196→24256 | Chaos не задет |
| smothering | pob_map_affix `of Smothering` | `LifeRecoveryRateMod`/`EnergyShieldRecoveryRateMod` 1→0.4, `LifeRegenRecovery` 259→104, `LifeLeechGainRate` 1122→449 | без изменений | мод только на восстановление; на удар не влияет |
| (stasis) | pob_map_affix | `LifeRegen`/`ManaRegen` →0, recoup снижен | без изменений | то же |
| profane | pob_map_affix `Profane` | Withered: `ChaosBaseTakenHitMult` 1.05→2.0, `ChaosTakenHit` 0→832, hits 8.86→4.17 | Chaos 5701→3001 | меняет множитель получаемого урона игрока по Chaos |

## Настоящие пробелы, которые нашлись по ходу

1. **Устаревшие поля в метриках сценария.** `scenarioMetrics` (`design-robustness.mjs`) копирует `...base`, поэтому `hits_to_die_rare` 8.86 и `hits_to_die_boss` 3.42 остаются базовыми во **всех** сценариях, рядом с верным `hits_to_die` (deadliness 7.11, profane 4.17). Читатель отчёта видит «ударов до смерти не изменилось».
   Фикс: в `scenarioMetrics` задавать `hits_to_die_rare: kind === 'rare' ? d.hits_to_die ?? null : null` и `hits_to_die_boss: kind === 'boss' ? d.hits_to_die ?? null : null`, по образцу `rare_dps`/`boss_dps`. Либо убрать эти два поля из строки сценария.
2. **`weakest_max_hit` — слабый сигнал опасности мода.** Он ловит только мод, который бьёт по самому слабому типу. Опасность мода карты нужно судить по уже существующему `vs_clean` из `summarize` в `analysis-encounter.mjs`: `hits_to_die_pct` (моды противника), `max_hit_pct`/`max_hit_type` (худшее изменение по типам, ловит exposure −33.3% и vulnerability −19%) и `ehp_pct`. `sweepVerdict` так и делает. В S6 `weakest_max_hit` оставить как абсолютный порог (критерий билда), а не как дельту для мода.
3. **Восстановление не входит в вердикт.** У smothering и stasis вердикт `ok`, потому что в `vs_clean` нет сравнения восстановления, хотя `defence.recovery_per_s` есть в обеих строках.
   Фикс: в `summarize` (`analysis-encounter.mjs`) добавить `recovery_pct: pct(defenceOf(c).recovery_per_s.total, row.defence.recovery_per_s.total)`. В `sweepVerdict` давать `caution`, если оно ≤ −40, и `avoid`, если ≤ −80 или если у билда нет другого восстановления. Пороги — эвристика, их надо записать в `thresholds`. Для stasis есть ось `no_regeneration` (`build_checks`), но в вердикт она не попала.

Числа PoB — условный расчёт против модельного rare (generic physical hit, `assumptions` в строках), не игровой тест.
