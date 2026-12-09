# S1: отказы seed-прототипов по сокетам

Прогон: `research/lab/benchmarks/scoreboard-s1-20261126`. Разобраны seed-прототипы hiero (seed, source-2, source-3), guardian seed, deadeye source-2, champion bladeblast source-2/3.
Изменены файлы: `scripts/physical-sockets.mjs`, `scripts/design-sockets.mjs` и тесты `feasibility-budget`, `feasibility-pob`, `design-integrity`.

## Гипотезы из задания

- «Новая главная группа длиннее сокетов слота» — **не подтверждено**: во всех семи случаях главная группа не длиннее сокетов слота автора (`seedLinks` ограничен длиной группы автора).
- «Цвета слота не подходят» — **подтверждено**, это главная причина `links_or_colours_mismatch` (см. ниже).
- «Группы автора на swap-оружии» — **не подтверждено**: ни в одном seed нет `useSecondWeaponSet=true`. Группы в `Weapon 1 Swap` (hiero source-2) давали только `unknown:socket_base_unknown` из-за magic-базы; это исправлено.

## По кодам отказа

### `requirements_unmet: You have too many gems in your <slot>` + `physical_socket_capacity` (hiero seed, hiero source-3, guardian seed)

**Причина (подключение, не проверка).** `evaluateSeeded` вызывает `trimHandAddedGems` и пишет `seed_hand_added_gems` в repairs, но обрезанные группы попадают в XML только если сработал `packAuraGroups` или `seed_reservation_drop`. В остальных случаях `finalChanges.skills` удаляет лишь главную группу, и в XML остаются (а) обрезанные ручные камни 1/0, (б) отключённые камни внутри включённых групп (`keptAll` их отбрасывает, но XML их хранит; PoB считает их в сокетах). Примеры: guardian seed — repairs сообщают о снятых Elemental Army / Unbound Ailments / Inspiration / Faster Attacks, а XML прототипа их содержит; в Weapon 1 — 8 камней автора (3 отключены) + Main при 6 сокетах.
Кроме того, `trimHandAddedGems` не видел главную группу и не считал её камни в слоте.

**Настоящая нехватка (честный отказ, если не чинить опцией ниже).** hiero seed, `Weapon 2` = Titanium Spirit Shield `B-B-B` (база — максимум 3), у автора в Endgame-наборе две группы на щите: Frostblink of Wintry Blast + Faster Casting + Cast when Damage Taken (+ отключённый Immortal Call) и Searing Bond + Multiple Totems + Enhance. Физически это невозможно у самого автора.

**Изменение (`design-sockets.mjs`, `trimHandAddedGems`).**
- Группа с `main:true` учитывается в счёте сокетов слота, но никогда не обрезается.
- Опция `{dropGroups:true}`: если после снятия ручных камней слот всё ещё переполнен, снимаются целые группы автора этого слота, последняя первой, пока не влезет. Возвращается в `dropped_groups` (`slot`, `label`, `gems`). По умолчанию выключено (старое поведение).

**Тест.** `design-integrity`: «the main group counts toward the slot but is never cut; dropGroups removes whole author groups last first».

**Подключение для мастера (`design-generate.mjs`, `evaluateSeeded`).**
1. Передавать главную группу в обрезку и писать результат в XML, заменяя все группы не от предметов. До прогона `final`, чтобы не тратить лишний расчёт:
   ```js
   const mainGroup = finalChanges.skills.add_groups[0]; // уже с выбранными supports
   const trim = trimHandAddedGems([mainGroup, ...keptAll], socketsOf, { dropGroups: true });
   finalChanges = { ...finalChanges, skills: { remove_groups: build.groups.filter(x => !x.source).map(x => x.index), add_groups: trim.groups } };
   ```
   `trim.groups[0]` — главная группа (она не снимается и идёт первой); `kept = trim.groups.slice(1)`. Дальнейшие шаги (`packAuraGroups`, сброс аур, `manaFallback`) уже работают с полным списком групп.
2. В repairs: `seed_hand_added_gems` (`trim.dropped`) и новый `seed_socket_overflow_groups` (`trim.dropped_groups`), если не пусто.
3. Если снимать целые группы автора нельзя по политике — вызывать без `dropGroups`; тогда hiero seed честно остаётся отказом `physical_socket_capacity` на `Weapon 2`.

Побочный эффект переписывания групп: флаги групп автора (`includeInFullDPS`, `mainActiveSkill`) и отключённые группы/камни не переносятся. На расчёт это не влияет (отключённые камни ничего не дают), FullDPS может измениться. Путь `packAuraGroups` уже так работает.

**Проверка коротким PoB (без `design generate`).** XML прототипов guardian seed, hiero seed и hiero source-3 + переписывание групп как в п. 1 (`dropGroups:true`). Предупреждений PoB о сокетах/камнях нет ни в одном. Физическая проверка после этого:
- guardian seed: `unknown:socket_relink_required@Weapon 1` (Summon Skeletons без supports + группа автора на одном 6L);
- hiero seed: остаётся `fail:links_or_colours_mismatch@Body Armour` (см. ниже), плюс `unknown` перекраски на Weapon 2 / Boots; снята группа Searing Bond;
- hiero source-3: `unknown:socket_recolour_required@Body Armour`.

### `links_or_colours_mismatch` (deadeye source-2, hiero seed / source-2 / source-3, champion bladeblast source-2/3)

**Причина — два ложных отказа.**
1. *Цвета.* У авторских предметов строка `Sockets:` часто не совпадает с цветами камней (предмет создан в PoB, цвета по умолчанию): deadeye source-2 Body `B-G-R-B-R-W` под 6 зелёных камней; champion boots `R-R-R-R` под три синих mine-камня; hiero source-2 Simple Robe `B-B-R` под три красных. Предмет без порчи можно перекрасить (Chromatic Orb, Crafting Bench) и перелинковать (Orb of Fusing, Bench) — значит, это не невозможность, а неучтённая стоимость.
2. *Группы без supports.* Проверка требовала, чтобы любая группа PoB лежала в одной связке. Группа только из активных камней (например, Malevolence + Pride + Vulnerability на The Gull; Tempest Shield + Herald of Ash + Herald of Purity + Zealotry; Flame Dash + Flesh and Stone + Shield Charge) связи не требует.

**Изменение (`physical-sockets.mjs`, `physicalSocketCheck`).**
- Группа, где все камни известны и ни один не support (`is_support` из базы гемов, `gemSupports()`), — «свободная»: её камни могут лежать в любых сокетах связок, которые не заняты группами с supports. Если данных о supports нет — по-старому все группы связанные (строгое прочтение).
- При несовпадении на предмете без `Corrupted` / `Mirrored` / «sockets cannot be modified»: `unknown` с кодом `socket_recolour_required` (раскладка подходит, если не смотреть на цвета), `socket_relink_required` (нужно менять связи, одна связанная группа) или `group_link_partition_unverified` (несколько связанных групп). На испорченном предмете — `fail:links_or_colours_mismatch`, как раньше.
- Число сокетов не ослаблено: камней больше, чем сокетов на предмете → `fail:physical_socket_capacity`; сокетов больше, чем позволяет база → `socket_class_capacity`.

**Честный отказ, оставшийся в данных.** hiero seed: Lightning Coil `Corrupted`, `G-G-G-G-G-G` под 5 красных + 1 синий камень. По тексту предмета перекрасить нельзя. Судя по строке `+2 aoe placeholder ^`, предмет собран автором в PoB, и цвета, возможно, не реальные, но доказательства этого нет — остаётся `fail`.

**Тесты.** `feasibility-budget`: «physical link, colour and Enlighten dependencies require actual sockets» (испорченный `B B` / `R-R` → fail; неиспорченный → `unknown:socket_relink_required` / `socket_recolour_required`; 2 камня в 1 сокете → `fail:physical_socket_capacity`; группа без supports `R G` → pass; без данных о supports → строже). `feasibility-pob`: реальный фикстурный XML, `B B B B B B` + Enlighten → `unknown:socket_relink_required`; с `Corrupted` → `fail`.

**Подключение.** Не нужно: `feasibilityOf` → `design-state` → `checks.sockets` берут новую логику автоматически. `design-search` (денежный поиск) по-прежнему требует `pass` — для него ничего не ослаблено.

### `sockets` / `physical_socket_capacity` в `export_not_verified`

`sockets` в списке — это предупреждения PoB «too many gems» (`design-state.mjs`, по самому PoB). Они уходят только при подключении п. 1 выше; проверку предупреждений PoB я не трогал. `physical_socket_capacity` — та же причина (камни в XML остались).

### Попутно: `unknown:socket_base_unknown`

`socketCapacity` не находил базу у magic-предметов (база внутри строки имени: «Smouldering Goat's Horn of Ease») и при диакритике («Maelstrom Staff» в PoB против «Maelström Staff» в каталоге). Теперь для magic берётся самое длинное имя базы, входящее в строку, а сравнение идёт без диакритики. Тест в `feasibility-budget`. Это сняло `unknown` с оружия hiero source-2 и guardian seed (после чего у guardian Weapon 1 стал виден настоящий счёт сокетов).

## Ожидание на прогоне (не проверено)

После подключения п. 1: из семи seed по сокетам `fail` остаётся только у hiero seed (испорченный Lightning Coil); остальные получают `unknown` (перекраска / перелинковка). Они не мешают `admissible`, но мешают `certified`. Другие причины отказа этих seed (мана, `item_structural_failure`, `mechanic_skill_source_required`, Dexterity) не относятся к этой задаче.

## Что не проверено

- `scoreboard run`, `design generate`, полный набор тестов и `search-delivery.test.mjs` не запускались.
- Сценарий с `useSecondWeaponSet=true` у seed не встретился в прогоне; логика swap не менялась.
- Стоимость перекраски/перелинковки не моделируется (отсюда `unknown`). Перекраска нескольких сокетов не своего цвета на базе другого атрибута может стоить дорого.
- Уникальные предметы с фиксированными цветами сокетов, кроме белых сокетов, отдельно не распознаются (их распознаёт только `Corrupted` / `Mirrored` / «sockets cannot be modified»).
- Свободная группа не ставится в свободные сокеты связки, уже занятой группой с supports (строгое прочтение: там её поддерживали бы чужие supports).
