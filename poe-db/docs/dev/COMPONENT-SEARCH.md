# Цели по компонентам урона и поиск архитектур

## Запрос

Создайте запрос из корня проекта через PowerShell 7.

```powershell
$r = (node poe-db/scripts/agent.mjs design request --skill "Fire Trap" --ascendancy Elementalist --level 95 | ConvertFrom-Json).request
$r | Add-Member target_scenario pinnacle
$r.minimum_requirements = @{ ignite_dps = 10000; life = 3500 }
$r | ConvertTo-Json -Depth 40 | Set-Content -Encoding utf8 request.json
node poe-db/scripts/agent.mjs design workflow --request request.json --out research/lab/example-components --generation-calcs 600 --refinement-calcs 24 --generation-seed none
```

Каталог вывода должен быть новым. Вместо числа у четырёх DoT-метрик можно указать строку `"dot_cap"`. В PoB 2.68.1 константа `Modules/Data.lua` равна 35 791 394. Проверка выполняется по исходным числам до округления. Несколько требований проверяются одновременно. Неизвестный результат не проходит порог.

| Ключ | Область |
|---|---|
| `target_scenario` | `normal`, `map_boss`, `pinnacle`, `uber` выбирают PoB enemyIsBoss с presetBossSkills None для sustained. Без ключа сохраняется исходная конфигурация. |
| `hit_dps` | TotalDPS выбранного действия игрока. Поддержка иных моделей зависит от выхода PoB. |
| `ignite_dps`, `bleed_dps`, `poison_dps`, `total_dot_dps` | IgniteDPS, BleedDPS, TotalPoisonDPS, TotalDotDPS. Для Poison требуется суммарное значение. Вручную складывать компоненты нельзя. |
| `full_dps` | FullDPS заданных групп PoB. При отсутствии значения остаётся unknown. |
| `ignite_chance`, `bleed_chance`, `poison_chance`, `hit_chance`, `crit_chance`, `ignite_duration` | Поля выбранного действия PoB в процентах и секундах. IgniteChance и IgniteChancePerHit различаются. |
| `physical_max_hit`, `fire_max_hit`, `cold_max_hit`, `lightning_max_hit`, `chaos_max_hit`, `ehp` | MaximumHitTaken и TotalEHP в целевом preset. |
| `life`, `energy_shield`, `maximum_mana`, `mana_unreserved`, `life_regen`, `mana_regen` | Пулы и RegenRecovery в секунду. Расход и degeneration проверяются отдельно. |
| `spell_suppression`, `block`, `spell_block` | Шансы PoB, проценты. |
| `boss_dps`, `rare_dps`, `weakest_max_hit`, `mana_sustain` | Сохранены прежние области. Первые две относятся к Map Boss и Rare указанного tier, третья к Rare, четвёртая к оплате основного действия. |

В robustness каждый сценарий подставляет собственного противника и собственные компоненты. Burst, Minion DPS, Attack/Cast Speed и длительный цикл Trigger не имеют новых отдельных порогов. Проверять `target_conditions`, `engine_warnings`, `applied_supports`, `unparsed_*`, `checks.resources`. Условный расчёт с активными Flasks не устанавливает uptime или возможность одновременного применения всех эффектов. Custom Modifiers при явном preset блокируют приёмку.

## Поиск и границы

* `design-directions` извлекает гипотезы из stat IDs и quality. Нулевые и неизвестные коэффициенты не пересчитываются вручную. Дополнительные веса влияют на дерево и порядок предложений. Для проверки нужны расчёты PoB. Третий маршрут сохраняет обычные веса.
* `growTree` оценивает ветку вместе с проходными узлами. Вариант Multiple Choice занимает одно место у родителя и не расходует отдельное Ascendancy Point. Дополнительные Passive Points используются при росте дерева, реальный лимит проверяет PoB.
* При отказе screening по Attributes или оплате возможен повторный расчёт с изменённым комплектом. Сохраняются обе ссылки на расчёт. Плохой результат не проходит в следующий этап.
* Для компонентных целей при seed none оставшиеся места после обычного отбора могут занять другие стратегии. На каждую нужно не менее 450 оставшихся расчётов. Это ограниченный multi-start. Полный перебор не выполняется.
* `design-packages` проверяет совместные изменения без требования, чтобы каждый компонент отдельно давал выигрыш. Для нехватки ресурсов доступны замена Support и освобождение Reservation. Для бонуса за Corrupted Items проверяется состояние группы Rare с сохранением модификаторов. Это гипотеза о результате крафта, доступность unknown. Цена не присваивается. В `repairs` сохраняются отвергнутые попытки и выбор. Автоматическое обучение на этих данных отключено.
* `constraints.uniques = "catalog"` включает поиск по фиксированным свойствам каталога и осям. Статус источника, наличие текста PoB, реальный вариант и цена проверяются отдельно. `corpus_hints=false` выключает подсказки для scratch, но не удаляет локальные данные, модель и оценки novelty.
* `equipment_pairs: true` в корне JSON добавляет к scratch проверку Bow и Quiver для Ignite, Bleed или Poison. Нужен Quiver в экипировке, без заданного денежного бюджета, при включённом joint search и разрешённых Unique. Генератор перебирает источники Influence, подбирает совместимые префиксы и суффиксы через item-builder, пробует три Elemental Resistances, усилитель Quiver из фиксированных строк каталога и варианты Corrupted Items. Каждый вариант получает собственное измерение PoB. Оценка цены остаётся отдельной задачей.
* `generation/report.json` содержит screen, direction, termination и observations. Логические списания включают кэш, варианты и резервирование. Наблюдения относятся к возвращённым ответам текущего процесса. При прерывании и восстановлении сумма может расходиться с логическими списаниями.
* `closest.xml` сохраняется только при проверенном replay, действующей оплате и известных числовых промахах. У него нет права на delivery. Если есть prototype.xml, проверить отдельно gate, robustness и ledger.

## Отдельные диагностические эксперименты

```powershell
node poe-db/experiments/action-cycle.mjs linked-actions.xml
node poe-db/experiments/gear-pairs.mjs candidate.xml request.json research/lab/pair-test
```

Для первого опыта нужен один Skill Set с несколькими активными действиями в основной группе. Оба действия должны быть однозначно различимы. В случае пары Channel и Trigger показан стресс при одновременных непрерывных расходах. Регенерация считается один раз при совпадении пулов. Неизвестны частота реальных платежей, другие навыки и простои. Второй опыт требует Bow и Quiver, без навыков в основном оружии. Он измеряет исходный комплект, каждую замену отдельно и обе сразу. Разность `joint − weapon − offhand + base` характеризует взаимодействие в данной конфигурации. Проверять `all_valid`, состояния и предупреждения отдельно. Положительная разность сама по себе не доказывает доступность предметов.

## Сравнение

Заморозить входы до изменений. В отдельном каталоге хранить `manifest.json` с массивом `tasks` из строк `[id, skill, ascendancy, generation, refinement, minimum_requirements]` и файлы `<id>.json` с полными запросами. Использовать безопасные ASCII id. Запускать по очереди.

```powershell
node poe-db/experiments/objective-bench.mjs run research/lab/my-trial current
node poe-db/experiments/objective-bench.mjs score research/lab/my-trial current
```

Сравниваются XML этапа generation при одинаковых лимитах. Дополнительные replay в score вынесены за лимит обеих версий. Они подтверждают числовые показатели и проверяют привязку XML к сохранённому состоянию. Перед публикацией учитывать ошибки, пропуски и разницу в числе реально использованных расчётов. Открытая задача разработки не засчитывается в независимую выборку.
