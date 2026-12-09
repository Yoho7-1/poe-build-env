# Волна 2 «Приёмка» — табло на замороженном коде, 09.12.2026

Код `9ea902d` (волна 1 принята), дерево `poe-db/scripts|test|ui` чистое (неотслеживаемый только `progress/price-wave1-20261209.md`). Код, тесты, данные и задачи табло не менялись. Прогноз координатора записан до прогона: private `research/lab/wave2-20261209/forecast.json`. Полный `node --test` в этой приёмке не запускался (не входил в поручение).

| Шаг | Команда (из корня проекта) | Итог |
|---|---|---|
| Табло | `scoreboard run --out research/lab/benchmarks/scoreboard-wave2-20261209 --generation-calcs 160 --refinement-calcs 24 --robustness-calcs 30` | exit 0, `complete: true`, 14:23:57–14:34:51 UTC, `wall_minutes` 10.91, расчётов 2089, ошибок 0 |
| QA | `scoreboard qa --dir … --out research/lab/wave2-20261209/qa` | exit 0, 10.5 с, 60/60 вызовов, `same_code: true`, verdict pass |
| Legality | `item legality research/lab/benchmarks/scoreboard-wave2-20261209 --out research/lab/wave2-20261209/legality.json` | exit 0, 1.9 с |

Fingerprint кода: `02617a52…`, `task_set_sha256` `3f26f8b5…`. Перезапусков не было. Во время прогона (14:24:01 UTC) координатор сделал commit `8dceb04`. В нём только документ `progress/price-wave1-20261209.md`; код и данные не менялись, и QA подтверждает `same_code: true`. Логи: private `research/lab/wave2-20261209/{run,qa,legality}.log`.

**Сравнение со старым табло 30.11 (`scoreboard-item-legality-1-20261130`, fingerprint `58c4f21b…`): набор задач изменился (`task_set_sha256` `271546ab…` → `3f26f8b5…`, Saboteur `craft_pricing`), код изменился (волны 0–1).** Это не повтор того же эксперимента.

## Прогноз против факта

| Пункт | Прогноз (диапазон) | Факт | Совпал |
|---|---|---|---|
| task_set_sha256 | `3f26f8b5…` | `3f26f8b57aa8…` | да |
| replay_valid | 9 (7–10) | **10/10** | в диапазоне, не точка |
| request_fit | 8 (7–9) | **9 pass, 1 unknown** (`saboteur-explosive-trap:budget`), 0 fail | в диапазоне (граница) |
| certified | 0 (0–0) | **0** | да |
| items_criterion_pass | 1 (0–3) | **4** (deadeye, slayer, hiero, saboteur; `prototype_gate.unknown_checks` без `items`) | **нет**, выше диапазона |
| sockets_unknown | 0 (0–1) | **0/10** (было 2/10) | да |
| budget_by_craft_estimate | 0 (0–0) | **0** (`summary.budget_estimate.budget_by_craft_estimate`) | да |
| qa | 10/10 conditional, 0 ready, 0 qa_failed | **10/10 conditional**, qa pass 10, fail/unknown/partial 0 | да |
| duration_min | 18 (10–35) | **10.91** (+0.17 QA) | в диапазоне (граница) |

Почему items выше прогноза: 2 из 4 pass (deadeye, slayer) получены не легализацией авторских rare, а сменой выданного прототипа на `Item Builder Rare` из генератора (все seeds отклонены, см. ниже). Hiero и Saboteur — те же предметы, что и 30.11; их `items` стал pass из-за нового кода легальности (волна 1).

## По задачам

Блокеры — из `tasks/<id>/report.json`: `prototype_gate` (`within_budget`, `unknown_checks`, `failed_checks`, `eligible`), `budget.status` и `budget.unknown[].reasons`, `budget.feasibility.items[]`, `budget.feasibility.sockets`. 30.11 — тот же отчёт старого табло (старый код).

| Задача | Valid | Fit | Cert | items | budget | sockets | Boss DPS 30.11 → 09.12 | Отличие от 30.11 |
|---|---|---|---|---|---|---|---|---|
| jugg-ground-slam | да | pass | нет | unknown (1) | unconfirmed, 16 `variant_quote_missing` | pass | 810 548 = | sockets unknown → pass |
| elem-fireball | да | pass | нет | unknown (4) | unconfirmed, 18 | pass | 596 649 = | без изменений |
| necro-srs | да | pass | нет | unknown (2) | unconfirmed, 17 | pass | 93 482 = | без изменений |
| deadeye-barrage | да | pass | нет | **pass** | unconfirmed, 16 | pass | 2 196 398 → **31 443** | **другой прототип** (fallback генератора) |
| slayer-cyclone | да | pass | нет | **pass** | unconfirmed, 15 | pass | 44 153 738 → **150 569** | **другой прототип** (fallback генератора) |
| guardian-skeletons | да | pass | нет | unknown (2) | unconfirmed, 21 | pass | 347 067 = | без изменений |
| occultist-essence-drain | да | pass | нет | unknown (3) | unconfirmed, 18 | pass | 577 666 = | без изменений |
| hiero-holy-flame-totem | да | pass | нет | **pass** | unconfirmed, 19 | pass | 274 503 = | items unknown → pass (код легальности) |
| saboteur-explosive-trap | да | **unknown** | нет | **pass** | unconfirmed, 17 (`budget_chaos` 300) | pass | 32 493 = | items unknown → pass; `eligible: false` (fit unknown) |
| champion-open-skill | да | pass | нет | unknown (2) | unconfirmed, 49 | pass | 4 345 340 = | sockets unknown → pass; расчётов 192 → 207 |

У всех 10: `admissible: true`, `failed_checks: []`, `partial: false`, `within_budget: false`, `budget.exact_chaos` и `estimated_chaos` 0–0 (нет подтверждённых и оценённых цен, это не «бесплатно»).

Причины `items: unknown` (активный набор, `budget.feasibility.items[].legality.reasons`):

- **jugg** Amulet — `enchant_source_unverified_3_30:talisman_enchant`.
- **elem** Weapon 1 — `not_in_base_pool:IncreasedMana2`; Helmet — `unmatched_explicit:merged_or_out_of_range`, `not_in_base_pool:IncreasedAccuracyPercentInfluence1`, `merged_lines_possible`, `structural_grouping_unknown`; Ring 1 — `unmatched_explicit:text_not_in_3_30`; Belt Abyssal Socket 1 — merged/structural.
- **necro** Helmet — `text_not_in_3_30`; Gloves — `text_not_in_3_30`, `unique_modifier_on_rare:DegenerationDamageEssence_1`.
- **guardian** Body Armour — `not_in_base_pool` / `natural_line_matched_bench_mod:EinharMasterFlatArmour3`; Ring 2 — `text_not_in_3_30`.
- **occultist** Helmet — `natural_line_matched_bench_mod:EinharMasterFlatArmour2_`, `not_in_base_pool:LocalIncreasedEnergyShield9`; Body Armour — `enchant_source_unverified_3_30:heist_enchant`; Belt — `not_in_base_pool:LocalIncreasedEnergyShield8`.
- **champion** Weapon 1 — `enchant_source_unverified_3_30:harvest_alternate_quality`; Gloves — `unique_modifier_on_rare:IncreasedLifeUniqueQuiver21`.

Saboteur: budget-критерий `unknown` (`detail.status: unconfirmed`, 300 chaos, `league`/`platform` null). Craft estimate (`summary.craft_estimates`): 9 rare, ни у одного нет оценки; причины `no_success_in_episodes` 4, `currency_price_unknown` 3, `implicit_outside_route` 2. Стадия Saboteur заняла 5.6 мин из 10.9.

QA: все проверки pass (claims, guide_ru, notes_ascii, share/import round trip, fresh_replay, identity). Support probes 50: 48 `damage_positive_utility_unknown`, 2 `damage_nonpositive_utility_unknown` (jugg — Endurance Charge on Melee Stun, saboteur — Charged Traps). Положительный урон не сертифицирует Support.

## Задачи, ставшие invalid

**Нет.** Replay-valid 10/10. Прогноз «до 5 invalid из-за нелегальных предметов» не подтвердился. Если прогнать текущий `item legality` по выдаче 30.11, получится 7 `unavailable_in_league` в 5 задачах (champion 2, deadeye 2, guardian 1, jugg 1, slayer 1). В выдаче 09.12 — 0 unavailable и 0 fail в активных наборах: генератор легализовал предметы или отклонил seed.

Не invalid, но выданный прототип сменился в двух задачах:

1. **deadeye-barrage.** 30.11 выдавался `source-2` seed (Lightning Arrow, 2.2M). 09.12 он отклонён: `item_unavailable_in_league`, Weapon 2, `base_not_released:unique_only:Ornate Quiver` (риск был в прогнозе). Остальные seeds: `seed` — `duplicate_enlighten` + items unknown; `source-3` — `item_structural_failure`. Выдан `barrage--deadeye` с `Item Builder Rare`: 10/15 предметов, все 10 rare pass, Boss DPS 31 443, EHP 39 699 → 16 478.
2. **slayer-cyclone — вероятный дефект кода волны 1 (не исправлял).** Все три Cyclone seeds 30.11 давали 25–54M; 09.12 все три отклонены с `no_damage` и `main_skill_supports_below_minimum` («0 supports on the main skill, 5 required»). В отчётах генерации (`generation/report.json`, `prototypes[].rare_replacement`, `inactive_item_sets`) у каждого seed легализован Ring 1 с item-granted Vulnerability: Synthesis implicit снят, legacy implicit приведён к диапазону 3.30. В XML прототипов (`generation/prototypes/cyclone--slayer--*seed.xml`) после этого:
   - группа `Main` (Body Armour) содержит только Cyclone, без 5 supports (seed: 22 → 17 `<Gem>`);
   - группа Ring 1 Vulnerability переехала **после** `Main` и получила новый id предмета (18 → 23, 10 → 23, 14 → 24);
   - `mainSocketGroup` не изменился (6/7/9), то есть указывает уже не на прежнюю группу.

   В итоге выдан fallback `cyclone--slayer` (`Item Builder Rare` 9/14), Boss DPS 44.2M → 150 569, EHP 84 645 → 15 387. Вероятное место: замена предмета с item-granted skill при легализации (`replace_items`/`legalizeBuildItems`). Это гипотеза по артефактам, код не читал и не проверял. Для координатора: воспроизвести на `cyclone--slayer--seed` до любой правки.

Fit в обеих задачах остался pass: request-fit не проверяет силу сборки, поэтому падение DPS в 70 и 290 раз табло не видит.

## Неактивные наборы и предметы-сироты (`legality.json`, `item_sets`)

Активный вердикт они не меняют. Сравнение с выдачей 30.11 (текущий код легальности на обоих каталогах):

| | 30.11 | 09.12 |
|---|---|---|
| inactive rare: pass / unknown / unavailable / fail | 75 / 19 / 8 / 3 | 82 / 20 / **0** / 3 |
| unreferenced rare: pass / unknown / unavailable / fail | 46 / 22 / 4 / 5 | 48 / 26 / **0** / 5 |

Unavailable убраны полностью. `fail` остался:
- guardian, неактивные наборы 9/19/23, Weapon 1 — `affix_group_conflict:WeaponCasterDamagePrefix`, `too_many_prefixes`;
- unreferenced: champion item 29, necro item 14, saboteur items 3/15/17 — `mod_above_item_level`, `too_many_prefixes/suffixes`, `affix_group_conflict`.

Легализация в генераторе закрывает unavailable, но не fail.

Активные наборы, 88 rare: 74 pass / 14 unknown / 0 unavailable / 0 fail. На 30.11 было 85 rare: 57 / 21 / 7 / 0. По задачам: `items_status` pass 4, unknown 6 (30.11: fail 5, unknown 3, pass 2).

## Главный блокер certification

**Budget — 10/10 задач.** У всех `prototype_gate.within_budget: false` и `budget.status: unconfirmed`. Все 206 позиций `budget.unknown` имеют единственную причину `variant_quote_missing` (это `summary.unknowns_total.price_requests` = 206). У deadeye, slayer и hiero `unknown_checks` и `failed_checks` пусты, `eligible: true`, и budget — единственный оставшийся блокер в gate. У Saboteur вдобавок `eligible: false`: request fit unknown по тому же budget.

Второй блокер — `items: unknown`, 6/10 (причины выше: ненайденный текст 3.30, `not_in_base_pool`, неподтверждённые источники enchant 3.30). Sockets больше не блокирует (0/10).

Craft estimate и market reference — не quote: `budget_by_craft_estimate` 0, `estimated_within_budget` 0. Без датированных quotes certified остаётся 0 при любом исходе items.

## Открытые вопросы координатору

1. Slayer: подтвердить и исправить потерю supports и сдвиг `mainSocketGroup` при легализации предмета с item-granted skill (вероятный дефект волны 1). Пока это не исправлено, сравнение slayer с 30.11 по метрикам бессмысленно.
2. Deadeye: отклонение Ornate Quiver корректно. Но fallback со слабым DPS проходит fit, поэтому табло не видит деградацию качества. Нужен ли критерий или предупреждение о падении силы относительно seed?
3. Fail в неактивных наборах и сиротах (guardian, champion, necro, saboteur) остаётся в выдаваемом XML.
