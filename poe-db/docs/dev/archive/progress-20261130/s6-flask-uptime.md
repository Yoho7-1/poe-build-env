# S6: частичный uptime фласок в `design robustness`

Статус: **фазы 1 и 2 готовы**, без commit. Кроме моего модуля, после снятия заморозки изменены `scripts/pob-worker.lua` и `scripts/pob.mjs` (только opt-in `changes.flask_report`; без флага поведение и ответ прежние).

## Что умеет PoB 2.68.1 (проверено в коде и headless)

- **Uptime считается только в tooltip предмета** (`Classes/ItemsTab.lua`, блок `-- flask uptime`, ~4940). В `mainOutput` его нет; есть только `FlaskChargeGen`/`UtilityFlaskChargeGen` и т. п. (charges/s).
- Формула PoB: `duration = flaskData.duration * (1 + FlaskDuration INC)`, `used = chargesUsed * (1 + FlaskChargesUsed INC)`,
  генерация = `FlaskChargesGenerated (+Utility/Life/Mana…) * gainMod` и `FlaskChargesGeneratedPerEmptyFlask * пустые слоты`.
  `minimum` = заряды за целые 3-с (5-с) тики длительности / used; `average` = gen*duration / (used*(1-шанс не потратить)); оба ≤ 100%.
  Вывод: `Flask uptime: X% average, Y% minimum` (целые, `%d`) или `Flask uptime: 100%`.
- **Учитывается только пассивная генерация** (belt/enchant/passives вида «Flasks gain N charges every M seconds»). Заряды от убийств, critов и ударов PoB не моделирует → это нижняя граница, а не uptime.
- Life/Mana фласки: строки uptime нет (кроме `LifeFlaskEffectNotRemoved`/`ManaFlaskEffectNotRemoved`).
- Enchant `Used when Charges reach full` (и другие `Used when …`): PoB показывает `(Not supported in PoB yet)`, строка попадает в `unparsed_item_modifiers`; на uptime и на расчёт не влияет. Автоматизация экономит кнопку, но не заряды.
- **Mageblood** (`CalcPerform.lua` ~1580): `LeftActiveMagicUtilityFlasks` ставит `env.flasks[item] = true` для magic utility фласок **независимо от `slot.active`**. Tooltip такой фласки при этом всё равно печатает генерационный uptime (у нас 0%/0%) — его надо заменять на «constant».
- Фласка с `active=false` и без Mageblood в `env.flasks` не попадает (проверено: Quicksilver normal → false).

Headless-проверка (одноразовый Lua через `scripts/pob-host.ps1`, копия скрипта вне репозитория, fixture `fireball-control.xml` + belt `Flasks gain 2 charges every 3 seconds`):

| Фласка | PoB tooltip |
|---|---|
| Granite (30% inc Duration, Q20, enchant Used when full) | `Lasts 9.40`, `30 of 60`, `0.67/s`, `Flask uptime: 20% average, 20% minimum`, enchant `Not supported in PoB yet` |
| Diamond Q20 | `Lasts 7.20`, `20 of 40`, `Flask uptime: 24% average, 20% minimum` |
| Divine Life Q20 | recovery, строки uptime нет |
| С Mageblood, magic utility, `active=false` | `env.flasks = true`; tooltip `0% average, 0% minimum` |
| Без генерации | `Flask uptime: 0% average, 0% minimum` (это не измеренный 0) |

`new('Tooltip'):Tooltip()` + `build.itemsTab:AddItemTooltip(tt, item, slot)` работают headless; `tt.lines[i].text` после `StripEscapes`.

## Дизайн

### Данные (worker, opt-in; реализовано)

`changes.flask_report: true` → `result.flask_report`: по одной строке на непустой слот `Flask N`:

```
{ slot, name, base, rarity, kind: 'utility'|'life'|'mana'|'hybrid', slot_active, env_active,
  constant: 'mageblood'|null,            // env_active && !slot_active, либо членство по той же логике, что CalcPerform
  tooltip: { uptime_avg_pct, uptime_min_pct, uptime_full, charges_generated_per_s, lines[] } | null,  // null = строки uptime нет
  unsupported_lines: [ ... ] }           // line.extra / "Not supported in PoB yet" строки предмета
```

Числа uptime — из строки tooltip PoB (`pob_item_tooltip`), т. е. считает PoB, а не наша модель. Сырые `flaskData` можно добавить для отладки, но не пересчитывать ими.

### Uptime фласки (`flaskUptime(row)`, чистая функция в design-robustness.mjs)

| Условие | `uptime` | `status` | `source` / `reasons` |
|---|---|---|---|
| не активна в XML и не Mageblood | null | `inactive_in_xml` | — |
| Mageblood (`constant`) | 1 | `constant` | `pob_env_mageblood` |
| нет `tooltip` (recovery-фласка, старый worker) | null | `unknown` | `pob_reports_no_uptime` |
| `uptime_full` или min ≥ 100 | 1 | `full_from_generation` | `pob_item_tooltip` |
| 0 < min < 100 | **null** | `lower_bound` | `lower_bound = min/100`, `generation_average = avg/100`, `charges_from_kills_crits_hits_not_modelled` |
| min = 0 | **null** | `unknown` | `lower_bound = 0`, та же причина |

`automation`: `unsupported_lines` с `^Used when` → `{ line, modelled: false }`; uptime не поднимает. Ни одна ветка не выдаёт угаданные 100% или 0%.

### Сценарий `boss:map_boss:partial_flasks` (stress)

- `planScenarios({ partialFlasks = true })` добавляет `{ id: 'boss:map_boss:partial_flasks', kind: 'boss', scenario: 'sustained', cost: 1, playerChanged: true, flasksPartial: true }` после `no_flasks`; в `DEFAULT_MANDATORY_SCENARIOS` не входит. CLI: `--no-partial-flasks` (строка в `robustnessHelp`/`robustnessCommand` — внутри моего файла).
- Это **PoB-расчёт**: активны только фласки с установленным uptime (`constant`, `full_from_generation`), неуверенные активные (`lower_bound`, `unknown`) выключаются через `replace_items … active:false` (`partialFlaskChanges(flasks, slotTexts)`). То есть «гарантированные фласки», нижняя граница вклада фласок, а не взвешенное по времени среднее.
- omitted: `no_flasks_in_build`; `flask_uptime_unavailable` (в baseline нет `flask_report`); `all_active_flasks_full_uptime` (сценарий совпал бы с baseline).
- В строке сценария: `flasks_off: [slot…]`, `flasks_kept: [slot…]`, `basis: 'guaranteed_flasks_only'`.
- `report.baseline.flasks = flask_report.map(flaskUptime)`.

### Approximation (отдельно от чисел PoB)

`partialUptimeApprox({ fullDps, partialDps, flasks })` → `{ basis: 'approximation', average_dps_range }`. Только если неуверенная фласка ровно одна и у неё есть `lower_bound`: среднее по времени DPS = u·full + (1−u)·partial, u ∈ [lower_bound, 1] → диапазон. Иначе `average_dps_range: null` с `reason` (`several_uncertain_flasks`, `no_lower_bound`, `dps_unknown`). Для TTK/EHP не применяется (нелинейно). Поле `approximation` в строке сценария, metrics остаются числами PoB.

### Прочее

- `NOT_CHECKED.flask_uptime` → «uptime from PoB tooltip (charge generation only); kill/crit/hit charges and `Used when` automation are not modelled; partial_flasks keeps only flasks with established uptime».
- `no_flasks`: фласки Mageblood остаются активными в PoB и при `active:false` (в игре тоже: они не используются, а действуют постоянно). Добавить в строку сценария `flasks_still_active` (constant-слоты) — сейчас это молча.

## Реализация (фаза 2)

- `scripts/pob-worker.lua`: при `request.flask_report` после расчёта по каждому `Flask 1..5` вызывается `new('Tooltip'):Tooltip()` + `itemsTab:AddItemTooltip`. Строка в `result.flask_report`: `slot, name, base, rarity, kind, slot_active, env_active` (`mainEnv.flasks`), `constant='mageblood'` (членство по той же логике, что в CalcPerform: orderedSlots, magic utility, Left/RightActiveMagicUtilityFlasks), `uptime_line`, `charges_generated_line`, `tooltip_lines` (Lasts/Consumes/Flask…/Charge…/recovered), `unsupported_lines` (`*ModLines` с `extra`), `base_duration_s/charges_used/charges_max` (справочно, не пересчитываются). Всё в `pcall`; ошибка → `flask_report_error`. Цена: один misc-расчёт (`toggleFlask`) на каждую фласку, только с флагом.
- `scripts/pob.mjs`: `flask_report` в списке разрешённых changes, проверка boolean, поля `flask_report`/`flask_report_error` в ответе только при флаге. Изменение worker и адаптера меняет хэш контракта → старый кэш расчётов перестаёт использоваться (обычное следствие правки worker).
- `scripts/design-robustness.mjs`:
  - экспорты `parseFlaskUptimeLine`, `flaskRowFromReport`, `flaskUptime`, `partialFlaskChanges`, `partialUptimeApprox`;
  - baseline-расчёт запускается с `flask_report: true`; replay экспорта (`verifyStateExport`) идёт без флага, и `replay_match` остаётся true (проверено и на fixture, и на XML с фласками);
  - `report.baseline.flasks` — uptime каждой фласки (таблица выше), `flask_report_error` при ошибке;
  - сценарий `boss:map_boss:partial_flasks` (stress, `partialFlasks = true` по умолчанию, CLI `--no-partial-flasks`): `basis: 'guaranteed_flasks_only'`, `flasks_off`, `flasks_kept`, `note`, `approximation` (отдельно от metrics). omitted: `no_flasks_in_build`, `flask_uptime_unavailable`, `all_active_flasks_established_uptime`, и только затем `calculation_limit` (сценарий, который не может отличаться от baseline, не попадает в лимит);
  - `no_flasks`: `flasks_still_active` — слоты Mageblood, которые PoB держит включёнными и при `active:false`;
  - `NOT_CHECKED.flask_uptime` обновлён: kill/crit/hit-заряды и `Used when` не моделируются, время-взвешенный DPS — approximation.
- Нижняя граница называется `lower_bound` (PoB `minimum`), `generation_average` — PoB `average` (только генерация). Ни одна ветка не выдаёт угаданные 100% или 0%.

## Тесты и проверка

- `node --test test/design-robustness.test.mjs` (из `poe-db`): **10/10 pass** (финальный прогон); до этого по шаблону `real XML|flask_report|calculation limit|real PoB scenarios` — **4/4 pass**, включая новый тест `flask_report` (Mageblood → `constant`, normal Quicksilver с `active:false` → `inactive_in_xml`; без флага поля `flask_report` в ответе нет) и интеграционный (Diamond `lower_bound 0.2`, Divine Life `unknown`, `flasks_off` обе, `role: stress`, `replay_match: true`).
- `node --test --test-name-pattern="replace_items.active switches a flask" test/pob-persistent.test.mjs` — 1/1 pass (persistent host с новым worker).
- `agent.mjs design robustness --help` показывает `--no-partial-flasks`. Отдельный CLI-прогон `design robustness` не делал: `robustnessReport` на реальном XML покрыт интеграционным тестом.
- В существующем тесте burst/no_flasks добавлен `partialFlasks: false` (список сценариев тот же).

## Не проверено / для мастера

- `design generate` вызывает robustness-стадию: теперь в ней по умолчанию есть stress-сценарий `partial_flasks` (+1 расчёт, только если в XML есть неуверенные активные фласки). Если в generate это не нужно — передавать `partialFlasks: false` (это файл design-generate, не мой).
- Правая сторона Mageblood (`Rightmost …`), несколько Mageblood-фласок и порядок слотов, `LifeFlaskEffectNotRemoved`/`ManaFlaskEffectNotRemoved` в живом PoB не проверены (логика скопирована из CalcPerform/ItemsTab).
- Approximation только для одной неуверенной фласки; при нескольких — `several_uncertain_flasks` (для честного взвешивания нужны 2^n расчётов комбинаций).
- Полные наборы тестов не запускались.
